import { act, createElement, Fragment, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { DesktopPetOverlayBridge } from "@/desktop/host";
import { FloatingPetHost, PinnedPetWindow } from "../floating-pet-host";
import { usePetPrefsStore } from "../pet-prefs-store";
import { OFFERED_PETS, petChoiceId } from "../petdex";
import { FRAME_H, FRAME_W } from "../pet-sheet";
import { PetOverlayRoot } from "./pet-overlay-root.web";
import { overlayWindowSize } from "./overlay-protocol";
import { usePinnedPetStates } from "./pinned-pet-states";

// One fully opaque sheet whose frames are transparent in the top-left quarter, so a pointer over
// that corner is "empty" and a pointer in the middle is the pet.
function sheetUrl(): string {
  const canvas = document.createElement("canvas");
  canvas.width = FRAME_W * 8;
  canvas.height = FRAME_H * 9;
  const ctx = canvas.getContext("2d")!;
  for (let row = 0; row < 9; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      ctx.fillStyle = "rgb(60,120,200)";
      ctx.fillRect(col * FRAME_W, row * FRAME_H, FRAME_W, FRAME_H);
      ctx.clearRect(col * FRAME_W, row * FRAME_H, FRAME_W / 4, FRAME_H / 4);
    }
  }
  return canvas.toDataURL("image/png");
}
const SHEET = sheetUrl();

interface FakeBridge extends DesktopPetOverlayBridge {
  controls: Array<(payload: unknown) => void>;
  states: Array<(payload: unknown) => void>;
}
function fakeBridge(isOverlayWindow: boolean): FakeBridge {
  const bridge: FakeBridge = {
    isOverlayWindow,
    controls: [],
    states: [],
    open: vi.fn(async (request) => ({ ok: true, bounds: { ...request.bounds, x: 700, y: 500 } })),
    close: vi.fn(async () => ({ ok: true })),
    setBounds: vi.fn(),
    setIgnoreMouse: vi.fn(),
    sendState: vi.fn(),
    sendControl: vi.fn(),
    onState: vi.fn((handler) => {
      bridge.states.push(handler);
      return () => undefined;
    }),
    onControl: vi.fn((handler) => {
      bridge.controls.push(handler);
      return () => {
        bridge.controls = bridge.controls.filter((entry) => entry !== handler);
      };
    }),
  };
  return bridge;
}
function install(bridge: DesktopPetOverlayBridge | null) {
  Object.assign(window, { ambleDesktop: bridge ? { petOverlay: bridge } : undefined });
}

const mounts: { root: Root; node: HTMLElement }[] = [];
function mount(element: ReactElement) {
  const node = document.createElement("div");
  document.body.append(node);
  const root = createRoot(node);
  act(() => root.render(element));
  mounts.push({ root, node });
  return { host: node, root };
}
// The store hydrates from storage asynchronously; let that finish before tests set state.
beforeAll(async () => {
  await usePetPrefsStore.persist.rehydrate();
});
beforeEach(() => {
  usePinnedPetStates.setState({ states: {} });
  usePetPrefsStore.setState({
    floating: true,
    pinned: {},
    roam: false,
    scale: 1,
    position: null,
  });
});
afterEach(() => {
  for (const { root, node } of mounts.splice(0)) {
    act(() => root.unmount());
    node.remove();
  }
  install(null);
});

const state = (patch: Record<string, unknown> = {}) => ({
  spritesheetUrl: SHEET,
  state: "idle",
  size: 96,
  line: null,
  burst: 0,
  ...patch,
});
function pushState(bridge: FakeBridge, payload: unknown) {
  act(() => bridge.states.forEach((handler) => handler(payload)));
}

// ---- the pop-out window -------------------------------------------------------------------

test("the pet window asks for its first state and draws nothing until it has one", () => {
  const bridge = fakeBridge(true);
  install(bridge);
  const { host } = mount(createElement(PetOverlayRoot));
  expect(bridge.sendControl).toHaveBeenCalledWith({ type: "ready" });
  expect(host.querySelector('[data-testid="pet-overlay-root"]')).toBeNull();
  pushState(bridge, state());
  expect(host.querySelector('[data-testid="pet-overlay-root"] canvas')).not.toBeNull();
});

test("it ignores a state that does not pass validation", () => {
  const bridge = fakeBridge(true);
  install(bridge);
  const { host } = mount(createElement(PetOverlayRoot));
  pushState(bridge, state({ size: 1 }));
  pushState(bridge, "nope");
  expect(host.querySelector('[data-testid="pet-overlay-root"]')).toBeNull();
});

test("it resizes its window to fit the pet, keeping the feet in place", () => {
  const bridge = fakeBridge(true);
  install(bridge);
  mount(createElement(PetOverlayRoot));
  pushState(bridge, state({ size: 200 }));
  const wanted = overlayWindowSize(200);
  const call = (bridge.setBounds as ReturnType<typeof vi.fn>).mock.calls.at(-1)![0];
  expect(call).toMatchObject(wanted);
  expect(call.y + call.height).toBe(window.screenY + window.outerHeight);
});

test("it shows the bubble line and plays a burst once per finish", () => {
  const bridge = fakeBridge(true);
  install(bridge);
  const { host } = mount(createElement(PetOverlayRoot));
  pushState(bridge, state({ state: "run", line: "working…" }));
  expect(host.querySelector('[data-testid="pet-overlay-bubble"]')?.textContent).toBe("working…");
  expect(host.querySelectorAll("canvas")).toHaveLength(1);
  pushState(bridge, state({ state: "wave", line: "done!", burst: 1 }));
  expect(host.querySelectorAll("canvas")).toHaveLength(2);
});

test("Alt and the wheel ask the app to resize; a plain wheel does nothing", () => {
  const bridge = fakeBridge(true);
  install(bridge);
  const { host } = mount(createElement(PetOverlayRoot));
  pushState(bridge, state());
  const root = host.querySelector<HTMLElement>('[data-testid="pet-overlay-root"]')!;
  const wheel = (init: WheelEventInit) =>
    act(() => {
      root.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, ...init }));
    });
  wheel({ deltaY: -100 });
  expect(bridge.sendControl).not.toHaveBeenCalledWith(expect.objectContaining({ type: "scale" }));
  wheel({ deltaY: -100, altKey: true });
  expect(bridge.sendControl).toHaveBeenCalledWith({ type: "scale", direction: 1 });
  wheel({ deltaY: 100, altKey: true });
  expect(bridge.sendControl).toHaveBeenCalledWith({ type: "scale", direction: -1 });
});

test("double-click asks the app to hide or show itself", () => {
  const bridge = fakeBridge(true);
  install(bridge);
  const { host } = mount(createElement(PetOverlayRoot));
  pushState(bridge, state());
  const root = host.querySelector<HTMLElement>('[data-testid="pet-overlay-root"]')!;
  act(() => {
    root.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  });
  expect(bridge.sendControl).toHaveBeenCalledWith({ type: "toggle-app" });
});

function pointer(type: string, init: PointerEventInit, target: Element) {
  act(() => {
    target.dispatchEvent(
      new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, ...init }),
    );
  });
}

test("dragging moves the window and reports where it was dropped", () => {
  const bridge = fakeBridge(true);
  install(bridge);
  const { host } = mount(createElement(PetOverlayRoot));
  pushState(bridge, state());
  const root = host.querySelector<HTMLElement>('[data-testid="pet-overlay-root"]')!;
  root.setPointerCapture = () => undefined;
  (bridge.setBounds as ReturnType<typeof vi.fn>).mockClear();
  pointer("pointerdown", { screenX: 400, screenY: 300 }, root);
  pointer("pointermove", { screenX: 450, screenY: 340 }, root);
  const moved = (bridge.setBounds as ReturnType<typeof vi.fn>).mock.calls.at(-1)![0];
  expect(moved.x).toBe(window.screenX + 50);
  expect(moved.y).toBe(window.screenY + 40);
  // The pet's own size, not the window's read-back size: above 100% display scaling Windows rounds
  // that up, and echoing it grows the window on every drag.
  expect(moved).toMatchObject(overlayWindowSize(96));
  pointer("pointerup", { screenX: 450, screenY: 340 }, root);
  expect(bridge.sendControl).toHaveBeenCalledWith(expect.objectContaining({ type: "bounds" }));
});

test("a click asks the Bot a question; double-click hides or shows the app without asking", async () => {
  const bridge = fakeBridge(true);
  install(bridge);
  const { host } = mount(createElement(PetOverlayRoot));
  pushState(bridge, state());
  const root = host.querySelector<HTMLElement>('[data-testid="pet-overlay-root"]')!;
  root.setPointerCapture = () => undefined;
  const click = () => {
    pointer("pointerdown", { screenX: 400, screenY: 300 }, root);
    pointer("pointermove", { screenX: 401, screenY: 301 }, root);
    pointer("pointerup", { screenX: 401, screenY: 301 }, root);
  };
  click();
  expect(bridge.sendControl).not.toHaveBeenCalledWith({ type: "ask" });
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(bridge.sendControl).toHaveBeenCalledWith({ type: "ask" });
  (bridge.sendControl as ReturnType<typeof vi.fn>).mockClear();
  // A double click clears the pending ask, so only toggle-app is sent.
  click();
  act(() => {
    root.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  });
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(bridge.sendControl).toHaveBeenCalledWith({ type: "toggle-app" });
  expect(bridge.sendControl).not.toHaveBeenCalledWith({ type: "ask" });
});

test("the transparent margins pass clicks through and the pet's pixels catch them", async () => {
  const bridge = fakeBridge(true);
  install(bridge);
  const { host } = mount(createElement(PetOverlayRoot));
  pushState(bridge, state());
  const root = host.querySelector<HTMLElement>('[data-testid="pet-overlay-root"]')!;
  const canvas = host.querySelector("canvas")!;
  // Wait for the sheet to decode and the first frame to be drawn.
  await expect
    .poll(
      () =>
        canvas.getContext("2d")!.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data[3],
    )
    .toBeGreaterThan(200);
  const rect = canvas.getBoundingClientRect();
  pointer(
    "pointermove",
    { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 },
    root,
  );
  expect(bridge.setIgnoreMouse).not.toHaveBeenCalledWith(true);
  pointer("pointermove", { clientX: rect.left + 2, clientY: rect.top + 2 }, root);
  expect(bridge.setIgnoreMouse).toHaveBeenLastCalledWith(true);
  pointer(
    "pointermove",
    { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 },
    root,
  );
  expect(bridge.setIgnoreMouse).toHaveBeenLastCalledWith(false);
  pointer("pointermove", { clientX: rect.right + 40, clientY: rect.top + 5 }, root);
  expect(bridge.setIgnoreMouse).toHaveBeenLastCalledWith(true);
});

// ---- the app window's side ---------------------------------------------------------------

function petHost(dotMascot = petChoiceId(OFFERED_PETS[0].slug)) {
  // What the Bots workspace mounts for one bot: its in-window pet and its desktop window.
  return createElement(
    Fragment,
    null,
    createElement(FloatingPetHost, { dot: { id: "bot", mascot: dotMascot }, state: "idle" }),
    createElement(PinnedPetWindow, { botId: "bot", mascot: dotMascot }),
  );
}

test("it stays in the app window until the person pops it out", () => {
  const bridge = fakeBridge(false);
  install(bridge);
  const { host: node } = mount(petHost());
  expect(node.querySelector('[data-testid="floating-bot-pet"]')).not.toBeNull();
  expect(bridge.open).not.toHaveBeenCalled();
});

test("popping out opens the window, hides the in-app pet and sends the first state", async () => {
  const bridge = fakeBridge(false);
  install(bridge);
  usePetPrefsStore.setState({ pinned: { bot: null } });
  const { host: node } = mount(petHost());
  expect(node.querySelector('[data-testid="floating-bot-pet"]')).toBeNull();
  await act(async () => {
    await Promise.resolve();
  });
  expect(bridge.open).toHaveBeenCalledOnce();
  const request = (bridge.open as ReturnType<typeof vi.fn>).mock.calls[0][0];
  expect(request.screen).toBe(false);
  expect(request.bounds).toMatchObject(overlayWindowSize(96));
  expect(bridge.sendState).toHaveBeenCalledWith(
    expect.objectContaining({
      spritesheetUrl: OFFERED_PETS[0].spritesheetUrl,
      state: "idle",
      size: 96,
    }),
  );
  expect(usePetPrefsStore.getState().pinned.bot).toMatchObject({ x: 700, y: 500 });
  expect(request.petId).toBe("bot");
});

test("it reopens where it was left, in screen coordinates", async () => {
  const bridge = fakeBridge(false);
  install(bridge);
  usePetPrefsStore.setState({
    pinned: { bot: { x: 900, y: 600, width: 160, height: 140 } },
  });
  mount(petHost());
  await act(async () => {
    await Promise.resolve();
  });
  const request = (bridge.open as ReturnType<typeof vi.fn>).mock.calls[0][0];
  expect(request.screen).toBe(true);
  expect(request.bounds.width).toBe(overlayWindowSize(96).width);
});

test("it answers 'ready' with the current state and applies drags and size changes", async () => {
  const bridge = fakeBridge(false);
  install(bridge);
  usePetPrefsStore.setState({ pinned: { bot: null } });
  mount(petHost());
  await act(async () => {
    await Promise.resolve();
  });
  (bridge.sendState as ReturnType<typeof vi.fn>).mockClear();
  act(() => bridge.controls.forEach((handler) => handler({ type: "ready", petId: "bot" })));
  expect(bridge.sendState).toHaveBeenCalledOnce();
  act(() =>
    bridge.controls.forEach((handler) =>
      handler({ type: "bounds", petId: "bot", bounds: { x: 5, y: 6, width: 160, height: 140 } }),
    ),
  );
  expect(usePetPrefsStore.getState().pinned.bot).toEqual({
    x: 5,
    y: 6,
    width: 160,
    height: 140,
  });
  act(() =>
    bridge.controls.forEach((handler) => handler({ type: "scale", petId: "bot", direction: 1 })),
  );
  expect(usePetPrefsStore.getState().scale).toBeCloseTo(1.1);
  expect(bridge.sendState).toHaveBeenLastCalledWith(expect.objectContaining({ size: 106 }));
  act(() =>
    bridge.controls.forEach((handler) => handler({ type: "scale", petId: "bot", direction: -1 })),
  );
  expect(usePetPrefsStore.getState().scale).toBeCloseTo(1);
});

test("closing the window on its own brings the pet back into the app", async () => {
  const bridge = fakeBridge(false);
  install(bridge);
  usePetPrefsStore.setState({ pinned: { bot: null } });
  const { host: node } = mount(petHost());
  await act(async () => {
    await Promise.resolve();
  });
  act(() => bridge.controls.forEach((handler) => handler({ type: "closed", petId: "bot" })));
  expect("bot" in usePetPrefsStore.getState().pinned).toBe(false);
  expect(node.querySelector('[data-testid="floating-bot-pet"]')).not.toBeNull();
});

test("leaving the page closes the window but remembers the choice", async () => {
  const bridge = fakeBridge(false);
  install(bridge);
  usePetPrefsStore.setState({ pinned: { bot: null } });
  const { root } = mount(petHost());
  await act(async () => {
    await Promise.resolve();
  });
  act(() => root.unmount());
  mounts.length = 0;
  expect(bridge.close).toHaveBeenCalledWith("bot");
  expect("bot" in usePetPrefsStore.getState().pinned).toBe(true);
});

test("a window that cannot open puts the pet back in the app", async () => {
  const bridge = fakeBridge(false);
  (bridge.open as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("no"));
  install(bridge);
  usePetPrefsStore.setState({ pinned: { bot: null } });
  mount(petHost());
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  expect("bot" in usePetPrefsStore.getState().pinned).toBe(false);
});

test("turning the pet off closes the pop-out window", async () => {
  const bridge = fakeBridge(false);
  install(bridge);
  usePetPrefsStore.setState({ pinned: { bot: null } });
  mount(petHost());
  await act(async () => {
    await Promise.resolve();
  });
  act(() => {
    usePetPrefsStore.getState().setPinned("bot", false);
  });
  expect(bridge.close).toHaveBeenCalledWith("bot");
});

test("a browser or a build without the bridge never tries to pop out", () => {
  install(null);
  usePetPrefsStore.setState({ pinned: { bot: null } });
  const { host: node } = mount(petHost());
  expect(node.querySelector('[data-testid="floating-bot-pet"]')).not.toBeNull();
});

test("two pinned bots each get their own window, and only their own reports apply", async () => {
  const bridge = fakeBridge(false);
  install(bridge);
  usePetPrefsStore.setState({ pinned: { one: null, two: null } });
  usePinnedPetStates.setState({ states: { two: "run" } });
  const mascot = petChoiceId(OFFERED_PETS[0].slug);
  mount(
    createElement(
      Fragment,
      null,
      createElement(PinnedPetWindow, { botId: "one", mascot }),
      createElement(PinnedPetWindow, { botId: "two", mascot }),
    ),
  );
  await act(async () => {
    await Promise.resolve();
  });
  const calls = (bridge.open as ReturnType<typeof vi.fn>).mock.calls.map(([request]) => request);
  expect(calls.map((request) => request.petId).sort()).toEqual(["one", "two"]);
  // Each window starts in its own spot.
  expect(new Set(calls.map((request) => request.bounds.x)).size).toBe(2);
  expect(bridge.sendState).toHaveBeenCalledWith(
    expect.objectContaining({ petId: "two", state: "run" }),
  );
  // A drag reported for one bot moves only that bot's saved spot.
  act(() =>
    bridge.controls.forEach((handler) =>
      handler({ type: "bounds", petId: "two", bounds: { x: 1, y: 2, width: 160, height: 140 } }),
    ),
  );
  expect(usePetPrefsStore.getState().pinned.two).toMatchObject({ x: 1, y: 2 });
  expect(usePetPrefsStore.getState().pinned.one).toMatchObject({ x: 700, y: 500 });
  // One window closing on its own unpins only that bot.
  act(() => bridge.controls.forEach((handler) => handler({ type: "closed", petId: "one" })));
  expect("one" in usePetPrefsStore.getState().pinned).toBe(false);
  expect("two" in usePetPrefsStore.getState().pinned).toBe(true);
});
