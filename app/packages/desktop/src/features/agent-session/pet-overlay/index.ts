// The pop-out pet window. Portions Copyright (c) 2025 Nous Research (MIT; see
// legal/third-party-notices.txt).
//
// Each pinned bot's pet gets one transparent, always-on-top window on the desktop. A window
// belongs to the app window that opened it: only that window can send it state or close it, only
// the pet window can move it or send controls back, and every payload is validated here. Window
// handles come in through `Dependencies`, because main.ts owns window lifecycle.
import type { BrowserWindow, IpcMainEvent, IpcMainInvokeEvent } from "electron";
import {
  overlayClickThroughSupported,
  readRect,
  resolveOverlayBounds,
  shouldPopInOnOverlayClosed,
  type DisplayArea,
  type Rect,
} from "./geometry.js";
import {
  PET_OVERLAY_CHANNELS,
  readOverlayControl,
  readOverlayState,
  readPetId,
} from "./protocol.js";

export interface Dependencies {
  handle: (
    channel: string,
    listener: (event: IpcMainInvokeEvent, value: unknown) => unknown,
  ) => void;
  on: (channel: string, listener: (event: IpcMainEvent, value: unknown) => void) => void;
  requireAppRequest: (event: IpcMainInvokeEvent | IpcMainEvent) => void;
  getWindow: (webContentsId: number) => BrowserWindow | null;
  createOverlayWindow: (bounds: Rect) => Promise<BrowserWindow>;
  displays: () => readonly DisplayArea[];
  isQuitting: () => boolean;
  platform?: string;
}

interface Overlay {
  window: BrowserWindow;
  originId: number;
  petId: string;
}

/** Windows open at once. Each is a transparent always-on-top window, so the count stays small. */
export const MAX_PET_OVERLAYS = 6;

function alive(window: BrowserWindow | null | undefined): window is BrowserWindow {
  return Boolean(window && !window.isDestroyed());
}

export { registerDesktopPetOverlay, type DesktopPetOverlayOptions } from "./desktop.js";
export function registerPetOverlay(input: Dependencies): void {
  // One window per pinned bot, keyed by the app window and the pet id. A message without a pet id
  // addresses the legacy single pet, `default`.
  const overlays = new Map<string, Overlay>();
  const keyOf = (originId: number, petId: string) => `${originId}:${petId}`;
  // Windows still loading, and closes asked for meanwhile.
  const starting = new Map<string, Promise<Overlay>>();
  const closeWhenReady = new Set<string>();
  // Windows the app itself closed (unpinned, or replaced). Their `closed` event is not reported
  // back: the app already knows, and a late report would reach a newer window for the same bot and
  // unpin it. A replaced window never touches its replacement.
  const closedByApp = new WeakSet<BrowserWindow>();

  const origin = (overlay: Overlay): BrowserWindow | null => {
    const window = input.getWindow(overlay.originId);
    return alive(window) ? window : null;
  };
  const anchorOf = (window: BrowserWindow | null): Rect | null => {
    if (!alive(window)) return null;
    try {
      return window.getContentBounds();
    } catch {
      return null;
    }
  };
  const place = (bounds: unknown, window: BrowserWindow | null): Rect | null =>
    resolveOverlayBounds(bounds, input.displays(), anchorOf(window));
  const fromOverlay = (event: IpcMainEvent | IpcMainInvokeEvent): Overlay | null => {
    input.requireAppRequest(event);
    for (const overlay of overlays.values()) {
      if (alive(overlay.window) && overlay.window.webContents.id === event.sender.id) {
        return overlay;
      }
    }
    return null;
  };
  const fromOrigin = (
    event: IpcMainEvent | IpcMainInvokeEvent,
    petId: string | null,
  ): Overlay | null => {
    input.requireAppRequest(event);
    if (petId === null) return null;
    const overlay = overlays.get(keyOf(event.sender.id, petId));
    return overlay && alive(overlay.window) ? overlay : null;
  };
  const closeOverlay = (overlay: Overlay) => {
    const key = keyOf(overlay.originId, overlay.petId);
    if (overlays.get(key) === overlay) overlays.delete(key);
    closedByApp.add(overlay.window);
    if (alive(overlay.window)) overlay.window.close();
  };

  // A fresh pop-out passes window-relative bounds so the pet lands where it stood; a remembered
  // spot passes screen bounds and is used as is.
  const onScreen = (requested: Rect, screen: boolean, opener: BrowserWindow): Rect => {
    const content = anchorOf(opener);
    if (screen || !content) return requested;
    return { ...requested, x: content.x + requested.x, y: content.y + requested.y };
  };
  // The pet window went away. Only one the person closed is reported, so the app pops the pet back in.
  const onOverlayClosed = (key: string, overlay: Overlay) => {
    if (overlays.get(key) === overlay) overlays.delete(key);
    if (closedByApp.has(overlay.window)) return;
    const home = input.getWindow(overlay.originId);
    if (
      shouldPopInOnOverlayClosed({ appQuitting: input.isQuitting(), originAlive: alive(home) }) &&
      alive(home)
    ) {
      home.webContents.send(PET_OVERLAY_CHANNELS.control, { type: "closed", petId: overlay.petId });
    }
  };

  input.handle(PET_OVERLAY_CHANNELS.open, async (event, value) => {
    input.requireAppRequest(event);
    const opener = input.getWindow(event.sender.id);
    if (!alive(opener)) throw new Error("The app window is unavailable");
    const request = (typeof value === "object" && value !== null ? value : {}) as {
      bounds?: unknown;
      screen?: unknown;
      petId?: unknown;
    };
    const petId = readPetId(request.petId);
    if (petId === null) throw new Error("PET_OVERLAY_INVALID_PET");
    const requested = readRect(request.bounds);
    if (!requested) throw new Error("PET_OVERLAY_INVALID_BOUNDS");
    const bounds = place(onScreen(requested, Boolean(request.screen), opener), opener);
    if (!bounds) throw new Error("PET_OVERLAY_INVALID_BOUNDS");
    const key = keyOf(event.sender.id, petId);
    // A second open while the first window is still loading joins it instead of making another.
    const inFlight = starting.get(key);
    if (inFlight) {
      const started = await inFlight.catch(() => null);
      if (started && alive(started.window)) started.window.setBounds(bounds);
      return { ok: true, bounds };
    }
    const existing = overlays.get(key);
    if (existing && alive(existing.window)) {
      existing.window.setBounds(bounds);
      existing.window.showInactive();
      return { ok: true, bounds };
    }
    // Another app window already shows this pet.
    for (const other of overlays.values()) {
      if (other.petId === petId && alive(other.window) && other.originId !== event.sender.id) {
        throw new Error("PET_OVERLAY_IN_USE");
      }
    }
    if (overlays.size >= MAX_PET_OVERLAYS) throw new Error("PET_OVERLAY_LIMIT");
    const originId = event.sender.id;
    const creating = input
      .createOverlayWindow(bounds)
      .then((window): Overlay => ({ window, originId, petId }));
    starting.set(key, creating);
    let created: Overlay;
    try {
      created = await creating;
    } finally {
      starting.delete(key);
    }
    const window = created.window;
    overlays.set(key, created);
    // A close requested while the window was loading takes effect now.
    if (closeWhenReady.delete(key)) {
      closeOverlay(created);
      return { ok: true, bounds };
    }
    window.on("closed", () => onOverlayClosed(key, created));
    const home = input.getWindow(created.originId);
    // Closing the window that owns the pet takes the pop-out with it.
    home?.once("closed", () => {
      if (overlays.get(key) === created) closeOverlay(created);
    });
    return { ok: true, bounds };
  });

  input.handle(PET_OVERLAY_CHANNELS.close, (event, value) => {
    const petId = readPetId(value);
    const current = fromOrigin(event, petId);
    if (current) closeOverlay(current);
    else if (petId !== null && starting.has(keyOf(event.sender.id, petId))) {
      closeWhenReady.add(keyOf(event.sender.id, petId));
    }
    return { ok: true };
  });

  input.on(PET_OVERLAY_CHANNELS.setBounds, (event, value) => {
    const current = fromOverlay(event);
    if (!current) return;
    const next = place(value, origin(current));
    if (!next) return;
    const [width, height] = current.window.getSize();
    // Only Linux rejects a programmatic resize of a non-resizable window. A transparent window
    // made resizable can stop being transparent on Windows and paint a black box, and above 100%
    // display scaling the size read back rarely matches, so this would run on every drag move.
    const resizing =
      (input.platform ?? process.platform) === "linux" &&
      (next.width !== width || next.height !== height);
    if (resizing && !current.window.isResizable()) current.window.setResizable(true);
    current.window.setBounds(next);
    if (resizing) current.window.setResizable(false);
  });

  input.on(PET_OVERLAY_CHANNELS.ignoreMouse, (event, value) => {
    const current = fromOverlay(event);
    if (!current || typeof value !== "boolean") return;
    if (value && !overlayClickThroughSupported(input.platform ?? process.platform)) return;
    current.window.setIgnoreMouseEvents(value, { forward: true });
  });

  input.on(PET_OVERLAY_CHANNELS.state, (event, value) => {
    const petId = readPetId(
      typeof value === "object" && value !== null ? (value as { petId?: unknown }).petId : null,
    );
    const current = fromOrigin(event, petId);
    if (!current) return;
    const state = readOverlayState(value);
    if (state) current.window.webContents.send(PET_OVERLAY_CHANNELS.state, state);
  });

  input.on(PET_OVERLAY_CHANNELS.control, (event, value) => {
    const current = fromOverlay(event);
    if (!current) return;
    const home = origin(current);
    if (!home) return;
    const control = readOverlayControl(value, readRect);
    if (!control) return;
    if (control.type === "toggle-app") {
      // Double-click: put the app away if it is up front, bring it back if it is buried.
      if (home.isMinimized() || !home.isVisible()) {
        home.show();
        home.focus();
      } else {
        home.minimize();
      }
      return;
    }
    if (control.type === "open-app") {
      if (home.isMinimized()) home.restore();
      home.show();
      home.focus();
      return;
    }
    if (control.type === "bounds") {
      // Report where the window really is after clamping, not what was asked for.
      const bounds = place(control.bounds, home) ?? control.bounds;
      home.webContents.send(PET_OVERLAY_CHANNELS.control, {
        type: "bounds",
        bounds,
        petId: current.petId,
      });
      return;
    }
    home.webContents.send(PET_OVERLAY_CHANNELS.control, { ...control, petId: current.petId });
  });
}
