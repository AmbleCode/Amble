// The floating live card window: one small always-on-top window showing a card from the
// chat, updated while its Bot keeps showing the same live card. Adapted from Hermes Conduit
// (MIT, Copyright (c) 2026 Hermes Conduit): ios/Conduit/Cards/FloatingLiveCardController.swift
// and FloatingLiveCardOverlay.swift.
import type { BrowserWindow, IpcMainEvent, IpcMainInvokeEvent } from "electron";
import { interfaceScale } from "../../../settings/interface-zoom.js";
import {
  FLOATING_LIVE_CARD_CHANNELS,
  readFloatingLiveCardControl,
  readFloatingLiveCardOverlayState,
  type FloatingCardCorner,
  type FloatingLiveCardOverlayState,
} from "./protocol.js";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const FLOATING_LIVE_CARD_MARGIN = 16;

export function floatingLiveCardSize(
  expanded: boolean,
  scale = 1,
): { width: number; height: number } {
  const size = expanded ? { width: 400, height: 380 } : { width: 320, height: 240 };
  return { width: Math.round(size.width * scale), height: Math.round(size.height * scale) };
}

/** Where the card sits inside a display's work area for a remembered corner. */
export function floatingLiveCardBounds(
  workArea: Rect,
  corner: FloatingCardCorner,
  expanded: boolean,
  scale = 1,
): Rect {
  const size = floatingLiveCardSize(expanded, scale);
  const width = Math.min(size.width, workArea.width);
  const height = Math.min(size.height, workArea.height);
  const right = corner === "topTrailing" || corner === "bottomTrailing";
  const bottom = corner === "bottomLeading" || corner === "bottomTrailing";
  const x = right
    ? workArea.x + workArea.width - width - FLOATING_LIVE_CARD_MARGIN
    : workArea.x + FLOATING_LIVE_CARD_MARGIN;
  const y = bottom
    ? workArea.y + workArea.height - height - FLOATING_LIVE_CARD_MARGIN
    : workArea.y + FLOATING_LIVE_CARD_MARGIN;
  return {
    x: Math.max(workArea.x, Math.round(x)),
    y: Math.max(workArea.y, Math.round(y)),
    width: Math.round(width),
    height: Math.round(height),
  };
}

export interface Dependencies {
  handle: (
    channel: string,
    listener: (event: IpcMainInvokeEvent, value: unknown) => unknown,
  ) => void;
  on: (channel: string, listener: (event: IpcMainEvent, value: unknown) => void) => void;
  requireAppRequest: (event: IpcMainInvokeEvent | IpcMainEvent) => void;
  getWindow: (webContentsId: number) => BrowserWindow | null;
  createOverlayWindow: (bounds: Rect) => Promise<BrowserWindow>;
  workAreaFor: (window: BrowserWindow | null) => Rect;
  isQuitting: () => boolean;
}

interface Overlay {
  window: BrowserWindow;
  originId: number;
  state: FloatingLiveCardOverlayState;
  layoutKey: string;
}

function alive(window: BrowserWindow | null | undefined): window is BrowserWindow {
  return Boolean(window && !window.isDestroyed());
}

const layoutKey = (state: FloatingLiveCardOverlayState) =>
  `${state.expanded ? "expanded" : "compact"}:${state.corner}`;

export { registerDesktopFloatingLiveCard, type DesktopFloatingLiveCardOptions } from "./desktop.js";
export {
  FLOATING_LIVE_CARD_CHANNELS,
  readFloatingLiveCardControl,
  readFloatingLiveCardOverlayState,
} from "./protocol.js";
export function registerFloatingLiveCard(input: Dependencies): void {
  const overlays = new Map<number, Overlay>();
  const starting = new Map<number, Promise<Overlay>>();
  const closeWhenReady = new Set<number>();
  const closedByApp = new WeakSet<BrowserWindow>();

  const originOf = (overlay: Overlay): BrowserWindow | null => {
    const window = input.getWindow(overlay.originId);
    return alive(window) ? window : null;
  };

  const fromOverlay = (event: IpcMainEvent | IpcMainInvokeEvent): Overlay | null => {
    input.requireAppRequest(event);
    for (const overlay of overlays.values()) {
      if (alive(overlay.window) && overlay.window.webContents.id === event.sender.id) {
        return overlay;
      }
    }
    return null;
  };

  const closeOverlay = (overlay: Overlay, tellOrigin: boolean) => {
    if (overlays.get(overlay.originId) === overlay) overlays.delete(overlay.originId);
    closedByApp.add(overlay.window);
    if (!alive(overlay.window)) return;
    overlay.window.close();
    if (tellOrigin) {
      const origin = originOf(overlay);
      origin?.webContents.send(FLOATING_LIVE_CARD_CHANNELS.control, { type: "closed" });
    }
  };

  const onOverlayClosed = (overlay: Overlay) => {
    if (overlays.get(overlay.originId) === overlay) overlays.delete(overlay.originId);
    if (closedByApp.has(overlay.window)) return;
    const origin = originOf(overlay);
    if (origin && !input.isQuitting()) {
      origin.webContents.send(FLOATING_LIVE_CARD_CHANNELS.control, { type: "closed" });
    }
  };

  const resizeForLayout = (overlay: Overlay, state: FloatingLiveCardOverlayState) => {
    const key = layoutKey(state);
    if (key === overlay.layoutKey) return;
    overlay.layoutKey = key;
    if (!alive(overlay.window)) return;
    const origin = originOf(overlay);
    overlay.window.setBounds(
      floatingLiveCardBounds(
        input.workAreaFor(origin ?? overlay.window),
        state.corner,
        state.expanded,
        interfaceScale(),
      ),
    );
  };

  input.handle(FLOATING_LIVE_CARD_CHANNELS.open, async (event, value) => {
    input.requireAppRequest(event);
    const opener = input.getWindow(event.sender.id);
    if (!alive(opener)) throw new Error("The app window is unavailable");
    const state = readFloatingLiveCardOverlayState(value);
    if (!state) throw new Error("FLOATING_LIVE_CARD_INVALID_STATE");
    const originId = event.sender.id;
    const existing = overlays.get(originId);
    if (existing && alive(existing.window)) {
      existing.state = state;
      resizeForLayout(existing, state);
      existing.window.webContents.send(FLOATING_LIVE_CARD_CHANNELS.state, state);
      existing.window.showInactive();
      return { ok: true };
    }
    const inFlight = starting.get(originId);
    if (inFlight) {
      const started = await inFlight.catch(() => null);
      if (started && alive(started.window)) {
        started.state = state;
        resizeForLayout(started, state);
        started.window.webContents.send(FLOATING_LIVE_CARD_CHANNELS.state, state);
        started.window.showInactive();
        return { ok: true };
      }
    }
    const bounds = floatingLiveCardBounds(
      input.workAreaFor(opener),
      state.corner,
      state.expanded,
      interfaceScale(),
    );
    const creating = input.createOverlayWindow(bounds).then(
      (window): Overlay => ({
        window,
        originId,
        state,
        layoutKey: layoutKey(state),
      }),
    );
    starting.set(originId, creating);
    let created: Overlay;
    try {
      created = await creating;
    } finally {
      starting.delete(originId);
    }
    if (!alive(created.window)) throw new Error("FLOATING_LIVE_CARD_FAILED");
    if (closeWhenReady.delete(originId)) {
      closeOverlay(created, false);
      return { ok: true };
    }
    overlays.set(originId, created);
    created.window.on("closed", () => onOverlayClosed(created));
    // Dragging the window snaps its remembered corner to the nearest one when the move ends.
    created.window.on("moved", () => {
      if (!alive(created.window)) return;
      const [x, y] = created.window.getPosition();
      const [width, height] = created.window.getSize();
      const area = input.workAreaFor(originOf(created) ?? created.window);
      const stateNow = created.state;
      const corner: FloatingCardCorner =
        `${y + height / 2 >= area.y + area.height / 2 ? "bottom" : "top"}${
          x + width / 2 >= area.x + area.width / 2 ? "Trailing" : "Leading"
        }` as FloatingCardCorner;
      if (corner === stateNow.corner) return;
      const origin = originOf(created);
      origin?.webContents.send(FLOATING_LIVE_CARD_CHANNELS.control, { type: "corner", corner });
    });
    // Closing the window that floats the card takes the floating card with it.
    opener.once("closed", () => {
      if (overlays.get(originId) === created) closeOverlay(created, false);
    });
    return { ok: true };
  });

  input.handle(FLOATING_LIVE_CARD_CHANNELS.close, (event) => {
    input.requireAppRequest(event);
    const existing = overlays.get(event.sender.id);
    if (existing) closeOverlay(existing, false);
    else if (starting.has(event.sender.id)) closeWhenReady.add(event.sender.id);
    return { ok: true };
  });

  input.on(FLOATING_LIVE_CARD_CHANNELS.state, (event, value) => {
    input.requireAppRequest(event);
    const overlay = overlays.get(event.sender.id);
    if (!overlay || !alive(overlay.window)) return;
    const state = readFloatingLiveCardOverlayState(value);
    if (!state) return;
    overlay.state = state;
    resizeForLayout(overlay, state);
    overlay.window.webContents.send(FLOATING_LIVE_CARD_CHANNELS.state, state);
  });

  input.on(FLOATING_LIVE_CARD_CHANNELS.control, (event, value) => {
    const overlay = fromOverlay(event);
    if (!overlay) return;
    const control = readFloatingLiveCardControl(value);
    if (!control) return;
    const origin = originOf(overlay);
    if (!origin) {
      if (control.type !== "corner") closeOverlay(overlay, false);
      return;
    }
    if (control.type === "restore") {
      if (origin.isMinimized()) origin.restore();
      origin.show();
      origin.focus();
    }
    if (control.type === "close") {
      origin.webContents.send(FLOATING_LIVE_CARD_CHANNELS.control, control);
      closeOverlay(overlay, false);
      return;
    }
    origin.webContents.send(FLOATING_LIVE_CARD_CHANNELS.control, control);
  });
}
