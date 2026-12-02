// An imported pet on the desktop, under the packaged app's own content policy. The policy cannot be
// lifted once a document has it, so these tests have their own file.
import { act, createElement, Fragment, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import type { DesktopPetOverlayBridge } from "@/desktop/host";
import { applyPackagedRendererPolicy } from "@/test/packaged-renderer-policy";
import { readOverlayState as desktopReadsState } from "../../../../../../../desktop/src/features/agent-session/pet-overlay/protocol";
import { customChoiceId } from "../custom-pets";
import { useCustomPetsStore } from "../custom-pets-store";
import { FloatingPetHost, PinnedPetWindow } from "../floating-pet-host";
import { useHostPetsStore } from "../host-pets";
import { usePetPrefsStore } from "../pet-prefs-store";
import { PetSettings } from "../pet-settings.web";
import { FRAME_H, FRAME_W } from "../pet-sheet";
import { PetOverlayRoot } from "./pet-overlay-root.web";

beforeAll(async () => {
  applyPackagedRendererPolicy(["connect-src", "img-src"]);
  await usePetPrefsStore.persist.rehydrate();
});

async function sheetBlob(): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = FRAME_W * 8;
  canvas.height = FRAME_H * 9;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "rgb(60,120,200)";
  context.fillRect(0, 0, canvas.width, canvas.height);
  return await new Promise((resolve) => canvas.toBlob((blob) => resolve(blob!), "image/png"));
}

interface FakeBridge extends DesktopPetOverlayBridge {
  states: Array<(payload: unknown) => void>;
}
function fakeBridge(isOverlayWindow: boolean): FakeBridge {
  const bridge: FakeBridge = {
    isOverlayWindow,
    states: [],
    open: vi.fn(async (request) => ({ ok: true, bounds: request.bounds })),
    close: vi.fn(async () => ({ ok: true })),
    setBounds: vi.fn(),
    setIgnoreMouse: vi.fn(),
    sendState: vi.fn(),
    sendControl: vi.fn(),
    onState: vi.fn((handler) => {
      bridge.states.push(handler);
      return () => undefined;
    }),
    onControl: vi.fn(() => () => undefined),
  };
  return bridge;
}
function install(bridge: DesktopPetOverlayBridge | null) {
  Object.assign(window, { ambleDesktop: bridge ? { petOverlay: bridge } : undefined });
}
const lastSent = (bridge: FakeBridge) =>
  (bridge.sendState as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[0] as
    | { spritesheetUrl: string }
    | undefined;

const mounts: { root: Root; node: HTMLElement }[] = [];
function mount(element: ReactElement) {
  const node = document.createElement("div");
  document.body.append(node);
  const root = createRoot(node);
  act(() => root.render(element));
  mounts.push({ root, node });
  return node;
}
afterEach(async () => {
  for (const { root, node } of mounts.splice(0)) {
    act(() => root.unmount());
    node.remove();
  }
  install(null);
  vi.restoreAllMocks();
  useHostPetsStore.setState({ hosts: {}, sheets: {} });
  for (const pet of useCustomPetsStore.getState().pets) {
    await useCustomPetsStore.getState().remove(pet.id);
  }
});

async function importPet(): Promise<string> {
  await useCustomPetsStore.getState().load();
  const file = new File([await sheetBlob()], "mine.png", { type: "image/png" });
  const result = await useCustomPetsStore.getState().importSheet({ file, name: "Mine" });
  if (!result.ok) throw new Error(`import refused: ${result.problem}`);
  return result.id;
}

function pin() {
  usePetPrefsStore.setState({ floating: true, pinned: { bot: null }, roam: false, scale: 1 });
}

/** The pet window's side: what the app window sent must draw visible pixels there. */
async function expectDrawn(payload: unknown) {
  const overlay = fakeBridge(true);
  install(overlay);
  const node = mount(createElement(PetOverlayRoot));
  act(() => overlay.states.forEach((handler) => handler(payload)));
  const canvas = node.querySelector("canvas")!;
  await expect
    .poll(
      () =>
        canvas.getContext("2d")!.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data[3],
    )
    .toBeGreaterThan(200);
}

test("the packaged policy refuses to fetch a blob address", async () => {
  const url = URL.createObjectURL(new Blob(["x"]));
  await expect(fetch(url)).rejects.toThrow();
  URL.revokeObjectURL(url);
});

test("a pet imported on this device reaches its desktop window and draws there", async () => {
  const id = await importPet();
  const bridge = fakeBridge(false);
  install(bridge);
  pin();
  mount(createElement(PinnedPetWindow, { botId: "bot", mascot: customChoiceId(id) }));
  await expect.poll(() => lastSent(bridge)?.spritesheetUrl).toMatch(/^data:image\/png;base64,/);
  const sent = lastSent(bridge);
  expect(desktopReadsState(sent)).not.toBeNull();
  await expectDrawn(sent);
});

test("a pet that only one of the person's computers holds reaches the desktop window", async () => {
  await useCustomPetsStore.getState().load();
  const bytes = new Uint8Array(await (await sheetBlob()).arrayBuffer());
  const data = btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
  const entry = {
    id: "remote-1",
    name: "Theirs",
    mime: "image/png" as const,
    width: FRAME_W * 8,
    height: FRAME_H * 9,
    bytes: bytes.length,
    createdAt: 1,
    revision: "r1",
  };
  useHostPetsStore.setState({
    hosts: {
      computer: {
        ready: true,
        entries: [entry],
        client: { songPets: async () => ({ type: "pet", pet: entry, data }) },
      },
    },
  });
  const bridge = fakeBridge(false);
  install(bridge);
  pin();
  mount(createElement(PinnedPetWindow, { botId: "bot", mascot: customChoiceId(entry.id) }));
  await expect.poll(() => lastSent(bridge)?.spritesheetUrl).toMatch(/^data:image\/png;base64,/);
  expect(desktopReadsState(lastSent(bridge))).not.toBeNull();
});

test("a sheet that cannot be read is reported, no empty window is left open, and the pin tries again", async () => {
  const id = await importPet();
  const choice = customChoiceId(id);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const read = vi
    .spyOn(FileReader.prototype, "readAsDataURL")
    .mockImplementation(function fail(this: FileReader) {
      queueMicrotask(() => this.dispatchEvent(new ProgressEvent("error")));
    });
  const bridge = fakeBridge(false);
  install(bridge);
  pin();
  const node = mount(
    createElement(
      Fragment,
      null,
      createElement(FloatingPetHost, { dot: { id: "bot", mascot: choice }, state: "idle" }),
      createElement(PinnedPetWindow, { botId: "bot", mascot: choice }),
      createElement(PetSettings, { botId: "bot", choice }),
    ),
  );
  await expect
    .poll(() => node.querySelector('[data-testid="song-pet-desktop-problem"]')?.textContent)
    .toContain("PET_OVERLAY_SHEET_UNREADABLE");
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("PET_OVERLAY_SHEET_UNREADABLE"));
  expect(bridge.sendState).not.toHaveBeenCalled();
  const opened = (bridge.open as ReturnType<typeof vi.fn>).mock.calls.length;
  expect((bridge.close as ReturnType<typeof vi.fn>).mock.calls.length).toBe(opened);
  // The person's choice is kept, and the pet is back beside the chat meanwhile.
  expect("bot" in usePetPrefsStore.getState().pinned).toBe(true);
  expect(node.querySelector('[data-testid="floating-bot-pet"]')).not.toBeNull();

  // The picture is readable again: turning the pin off clears the report, and on reads it again.
  read.mockRestore();
  const attempts = vi.spyOn(FileReader.prototype, "readAsDataURL");
  act(() => usePetPrefsStore.getState().setPinned("bot", false));
  await expect
    .poll(() => node.querySelector('[data-testid="song-pet-desktop-problem"]'))
    .toBeNull();
  act(() => usePetPrefsStore.getState().setPinned("bot", true));
  await expect.poll(() => attempts.mock.calls.length, { timeout: 5000 }).toBe(1);
  expect(node.querySelector('[data-testid="song-pet-desktop-problem"]')).toBeNull();
  expect("bot" in usePetPrefsStore.getState().pinned).toBe(true);
});
