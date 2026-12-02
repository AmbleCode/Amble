import { act, createElement, Fragment, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { DesktopPetOverlayBridge } from "@/desktop/host";
import { emptyDotsData } from "./model";
import { OFFERED_PETS, petChoiceId } from "./pets/petdex";
import { usePetPrefsStore } from "./pets/pet-prefs-store";
import { useReportPinnedPetState } from "./pets/floating-pet-host";
import { usePinnedPetStates } from "./pets/overlay/pinned-pet-states";
import { PinnedPetWindows } from "./pinned-pet-windows";
import type { DotsSnapshot } from "./repository";

const MASCOT = petChoiceId(OFFERED_PETS[0].slug);

function dotsWith(ids: string[]) {
  const snapshot: DotsSnapshot = {
    data: {
      ...emptyDotsData(),
      dots: ids.map((id) => ({ id, name: id, instructions: "", spaceId: null, mascot: MASCOT })),
    },
    status: "saved",
    ready: true,
    code: null,
  };
  return { subscribe: () => () => undefined, getSnapshot: () => snapshot };
}

function fakeBridge(open?: DesktopPetOverlayBridge["open"]) {
  const controls: Array<(payload: unknown) => void> = [];
  const bridge: DesktopPetOverlayBridge = {
    isOverlayWindow: false,
    open: vi.fn(open ?? (async (request) => ({ ok: true, bounds: request.bounds }))),
    close: vi.fn(async () => ({ ok: true })),
    setBounds: vi.fn(),
    setIgnoreMouse: vi.fn(),
    sendState: vi.fn(),
    sendControl: vi.fn(),
    onState: vi.fn(() => () => undefined),
    onControl: vi.fn((handler) => {
      controls.push(handler);
      return () => undefined;
    }),
  };
  return bridge;
}
function install(bridge: DesktopPetOverlayBridge | null, window: object = {}) {
  Object.assign(globalThis.window, {
    ambleDesktop: bridge ? { petOverlay: bridge, window } : undefined,
  });
}

const mounts: { root: Root; node: HTMLElement }[] = [];
function mount(element: ReactElement) {
  const node = document.createElement("div");
  document.body.append(node);
  const root = createRoot(node);
  act(() => root.render(element));
  mounts.push({ root, node });
}
const settle = () =>
  act(async () => {
    for (let index = 0; index < 5; index += 1) await Promise.resolve();
  });

beforeAll(async () => {
  await usePetPrefsStore.persist.rehydrate();
});
beforeEach(() => {
  usePinnedPetStates.setState({ states: {} });
  usePetPrefsStore.setState({ floating: false, pinned: {}, roam: false, scale: 1, position: null });
});
afterEach(() => {
  for (const { root, node } of mounts.splice(0)) {
    act(() => root.unmount());
    node.remove();
  }
  install(null);
});

test("a pinned bot's pet is on the desktop from start-up, without opening Bots", async () => {
  const bridge = fakeBridge();
  install(bridge);
  usePetPrefsStore.setState({ pinned: { pip: { x: 900, y: 600, width: 160, height: 140 } } });
  mount(createElement(PinnedPetWindows, { dots: dotsWith(["pip", "other"]) }));
  await settle();
  expect(bridge.open).toHaveBeenCalledOnce();
  expect(bridge.open).toHaveBeenCalledWith(expect.objectContaining({ petId: "pip", screen: true }));
  expect(bridge.sendState).toHaveBeenCalledWith(
    expect.objectContaining({ petId: "pip", state: "idle" }),
  );
  expect(usePetPrefsStore.getState().pinned).toHaveProperty("pip");
});

test("a Bots view animates the desktop pet without owning its window", async () => {
  const bridge = fakeBridge();
  install(bridge);
  usePetPrefsStore.setState({ pinned: { pip: null } });
  function BotsView() {
    useReportPinnedPetState("pip", "run");
    return null;
  }
  mount(
    createElement(
      Fragment,
      null,
      createElement(PinnedPetWindows, { dots: dotsWith(["pip"]) }),
      createElement(BotsView),
    ),
  );
  await settle();
  expect(bridge.sendState).toHaveBeenCalledWith(
    expect.objectContaining({ petId: "pip", state: "run" }),
  );
  // Leaving Bots does not close the window or unpin the pet.
  const [{ root }] = mounts;
  act(() =>
    root.render(
      createElement(
        Fragment,
        null,
        createElement(PinnedPetWindows, { dots: dotsWith(["pip"]) }),
        null,
      ),
    ),
  );
  await settle();
  expect(bridge.close).not.toHaveBeenCalled();
  expect(usePetPrefsStore.getState().pinned).toHaveProperty("pip");
});

test("a pet another app window already shows stays pinned", async () => {
  const bridge = fakeBridge(async () => {
    throw new Error("Error invoking remote method 'amble:pet-overlay:open': PET_OVERLAY_IN_USE");
  });
  install(bridge);
  usePetPrefsStore.setState({ pinned: { pip: null } });
  mount(createElement(PinnedPetWindows, { dots: dotsWith(["pip"]) }));
  await settle();
  expect(bridge.open).toHaveBeenCalledOnce();
  expect(usePetPrefsStore.getState().pinned).toHaveProperty("pip");
});

test("a detached panel window never opens the desktop pet", async () => {
  const bridge = fakeBridge();
  install(bridge, { detachedTabToken: "tab" });
  usePetPrefsStore.setState({ pinned: { pip: null } });
  mount(createElement(PinnedPetWindows, { dots: dotsWith(["pip"]) }));
  await settle();
  expect(bridge.open).not.toHaveBeenCalled();
});
