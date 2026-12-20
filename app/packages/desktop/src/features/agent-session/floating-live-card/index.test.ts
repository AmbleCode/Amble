import { describe, expect, it } from "vitest";
import {
  floatingLiveCardBounds,
  floatingLiveCardSize,
  registerFloatingLiveCard,
  type Dependencies,
  type Rect,
} from "./index";
import {
  FLOATING_LIVE_CARD_CHANNELS,
  readFloatingLiveCardControl,
  readFloatingLiveCardOverlayState,
} from "./protocol";

const card = {
  component: "show_progress",
  value: {
    title: "Deploy",
    basis: "given",
    points: [{ label: "Steps", value: 1, target: 3 }],
  },
};
const state = {
  card,
  source: { serverId: "server-1", agentId: "agent-1" },
  paused: false,
  expanded: false,
  corner: "bottomTrailing",
};

const workArea: Rect = { x: 0, y: 0, width: 1920, height: 1040 };

class FakeWindow {
  id: number;
  bounds: Rect;
  destroyed = false;
  visible = true;
  focused = false;
  minimized = false;
  sent: Array<{ channel: string; value: unknown }> = [];
  closedListeners: Array<() => void> = [];
  movedListeners: Array<() => void> = [];
  webContents = {
    id: 0,
    send: (channel: string, value: unknown) => this.sent.push({ channel, value }),
  };
  constructor(id: number, bounds: Rect) {
    this.id = id;
    this.bounds = bounds;
    this.webContents.id = id;
  }
  isDestroyed() {
    return this.destroyed;
  }
  close() {
    this.destroyed = true;
    for (const listener of this.closedListeners.splice(0)) listener();
  }
  on(event: string, listener: () => void) {
    if (event === "closed") this.closedListeners.push(listener);
    if (event === "moved") this.movedListeners.push(listener);
  }
  once(event: string, listener: () => void) {
    this.on(event, listener);
  }
  setBounds(bounds: Rect) {
    this.bounds = bounds;
  }
  getBounds() {
    return this.bounds;
  }
  getPosition() {
    return [this.bounds.x, this.bounds.y];
  }
  getSize() {
    return [this.bounds.width, this.bounds.height];
  }
  showInactive() {
    this.visible = true;
  }
  show() {
    this.visible = true;
  }
  focus() {
    this.focused = true;
  }
  restore() {
    this.minimized = false;
  }
  isMinimized() {
    return this.minimized;
  }
}

function setup() {
  const handlers = new Map<string, (event: unknown, value: unknown) => unknown>();
  const listeners = new Map<string, (event: unknown, value: unknown) => void>();
  const windows = new Map<number, FakeWindow>();
  let nextId = 100;
  const created: FakeWindow[] = [];
  const origin = new FakeWindow(1, { x: 0, y: 0, width: 1000, height: 700 });
  windows.set(1, origin);
  const originEvent = { sender: { id: 1 } };
  const deps: Dependencies = {
    handle: (channel, listener) => handlers.set(channel, listener),
    on: (channel, listener) => listeners.set(channel, listener),
    requireAppRequest: () => undefined,
    getWindow: (id) => windows.get(id) ?? null,
    createOverlayWindow: async (bounds) => {
      const window = new FakeWindow(nextId, bounds);
      windows.set(nextId, window);
      nextId += 1;
      created.push(window);
      return window as unknown as import("electron").BrowserWindow;
    },
    workAreaFor: () => workArea,
    isQuitting: () => false,
  };
  registerFloatingLiveCard(deps);
  const invoke = (channel: string, event: unknown, value?: unknown) =>
    handlers.get(channel)!(event, value);
  const send = (channel: string, event: unknown, value?: unknown) =>
    listeners.get(channel)!(event, value);
  return { handlers, listeners, windows, origin, originEvent, created, invoke, send };
}

describe("floating live card bounds", () => {
  it("places compact and expanded cards inside the work area margin", () => {
    expect(floatingLiveCardSize(false)).toEqual({ width: 320, height: 240 });
    expect(floatingLiveCardSize(true)).toEqual({ width: 400, height: 380 });
    expect(floatingLiveCardBounds(workArea, "topLeading", false)).toEqual({
      x: 16,
      y: 16,
      width: 320,
      height: 240,
    });
    expect(floatingLiveCardBounds(workArea, "bottomTrailing", false)).toEqual({
      x: 1584,
      y: 784,
      width: 320,
      height: 240,
    });
    expect(
      floatingLiveCardBounds({ x: 0, y: 0, width: 300, height: 200 }, "bottomTrailing", true),
    ).toEqual({
      x: 0,
      y: 0,
      width: 300,
      height: 200,
    });
  });
});

describe("floating live card protocol", () => {
  it("validates state and controls", () => {
    expect(readFloatingLiveCardOverlayState(state)).toEqual(state);
    expect(
      readFloatingLiveCardOverlayState({ ...state, card: { component: "show_form", value: {} } }),
    ).toBeNull();
    expect(readFloatingLiveCardControl({ type: "corner", corner: "topLeading" })).toEqual({
      type: "corner",
      corner: "topLeading",
    });
    expect(readFloatingLiveCardControl({ type: "corner", corner: "x" })).toBeNull();
    expect(readFloatingLiveCardControl({ type: "other" })).toBeNull();
  });
});

describe("registerFloatingLiveCard", () => {
  it("opens one window per app window and forwards state and controls", async () => {
    const { invoke, send, created, origin, originEvent } = setup();
    await expect(invoke(FLOATING_LIVE_CARD_CHANNELS.open, originEvent, state)).resolves.toEqual({
      ok: true,
    });
    expect(created).toHaveLength(1);
    const overlay = created[0]!;
    expect(overlay.bounds).toEqual({ x: 1584, y: 784, width: 320, height: 240 });

    const overlayEvent = { sender: { id: overlay.webContents.id } };
    // Overlay asks for state; main forwards ready so the app sends it.
    send(FLOATING_LIVE_CARD_CHANNELS.control, overlayEvent, { type: "ready" });
    expect(origin.sent.at(-1)).toEqual({
      channel: FLOATING_LIVE_CARD_CHANNELS.control,
      value: { type: "ready" },
    });
    // App updates state; main sends it and resizes when expanded changes.
    const expanded = { ...state, expanded: true, corner: "topLeading" };
    send(FLOATING_LIVE_CARD_CHANNELS.state, originEvent, expanded);
    expect(overlay.sent.at(-1)).toEqual({
      channel: FLOATING_LIVE_CARD_CHANNELS.state,
      value: expanded,
    });
    expect(overlay.bounds).toEqual({ x: 16, y: 16, width: 400, height: 380 });
    // Overlay pauses and restores; controls reach the app, restore focuses it.
    send(FLOATING_LIVE_CARD_CHANNELS.control, overlayEvent, { type: "toggle-pause" });
    expect(origin.sent.at(-1)?.value).toEqual({ type: "toggle-pause" });
    send(FLOATING_LIVE_CARD_CHANNELS.control, overlayEvent, { type: "restore" });
    expect(origin.focused).toBe(true);
    expect(origin.sent.at(-1)?.value).toEqual({ type: "restore" });
  });

  it("closes the floating window when the app closes it or its window closes", async () => {
    const { invoke, send, created, originEvent, origin } = setup();
    await invoke(FLOATING_LIVE_CARD_CHANNELS.open, originEvent, state);
    const overlay = created[0]!;
    await invoke(FLOATING_LIVE_CARD_CHANNELS.close, originEvent);
    expect(overlay.destroyed).toBe(true);
    expect(origin.sent).toHaveLength(0);

    // A window the person closes reports closed back to its app window.
    await invoke(FLOATING_LIVE_CARD_CHANNELS.open, originEvent, state);
    const second = created[1]!;
    const overlayEvent = { sender: { id: second.webContents.id } };
    send(FLOATING_LIVE_CARD_CHANNELS.control, overlayEvent, { type: "close" });
    expect(second.destroyed).toBe(true);
    expect(origin.sent.at(-1)?.value).toEqual({ type: "close" });
    await invoke(FLOATING_LIVE_CARD_CHANNELS.open, originEvent, state);
    const third = created[2]!;
    third.close();
    expect(origin.sent.at(-1)?.value).toEqual({ type: "closed" });
  });

  it("reports a snapped corner when the window is dragged", async () => {
    const { invoke, created, originEvent, origin } = setup();
    await invoke(FLOATING_LIVE_CARD_CHANNELS.open, originEvent, state);
    const overlay = created[0]!;
    overlay.bounds = { x: 20, y: 20, width: 320, height: 240 };
    for (const listener of overlay.movedListeners) listener();
    expect(origin.sent.at(-1)?.value).toEqual({ type: "corner", corner: "topLeading" });
  });

  it("ignores state from a window that is not the overlay and refuses invalid state", async () => {
    const { invoke, send, created, originEvent, origin } = setup();
    await expect(
      invoke(FLOATING_LIVE_CARD_CHANNELS.open, originEvent, { ...state, paused: "yes" }),
    ).rejects.toThrow("FLOATING_LIVE_CARD_INVALID_STATE");
    expect(created).toHaveLength(0);
    await invoke(FLOATING_LIVE_CARD_CHANNELS.open, originEvent, state);
    send(FLOATING_LIVE_CARD_CHANNELS.control, originEvent, { type: "ready" });
    expect(origin.sent).toHaveLength(0);
  });
});
