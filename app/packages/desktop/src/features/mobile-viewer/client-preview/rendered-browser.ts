import { BrowserWindow, session } from "electron";
import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { resolvePreviewNavigationUrl } from "@getpaseo/protocol/preview-navigation";
import { RenderedBrowserKeyboard } from "./rendered-keyboard.js";
import {
  PreviewGuestAuthentication,
  createPreviewAuthDispatchPort,
  previewAuthDispatchPreloadPath,
  type PreviewGuestCompletionGuard,
} from "../preview-authentication/index.js";
import {
  PREVIEW_AUTH_USER_AGENT,
  parsePreviewAuthIntent,
  type PreviewAuthCapturedIntent,
  type PreviewAuthSignal,
} from "@getpaseo/protocol/preview-authentication";

/** Host-only renderer for an already admitted project preview lease. */
export interface RenderedBrowserInput {
  /** Resolved by PreviewSessions on the daemon. Never taken from a client URL. */
  port: number;
  signal: AbortSignal;
  width: number;
  height: number;
  initialPath?: string;
  /**
   * Host-held connection cookie for the Amble-run IDE engine on `port`. It is set in
   * this private partition only and is never sent to the viewer.
   */
  engineCookie?: { name: string; value: string };
}

export type RenderedBrowserInputEvent =
  | {
      kind: "pointer";
      action: "move" | "down" | "up";
      x: number;
      y: number;
      button?: "left" | "right";
    }
  | { kind: "scroll"; x: number; y: number; deltaX: number; deltaY: number }
  | { kind: "text"; text: string }
  | { kind: "key"; action: "down" | "up"; key: string; code: string };

export interface RenderedBrowserVideoFrame {
  width: number;
  height: number;
  /** Electron NativeImage bitmap: tightly packed BGRA, never guest IPC. */
  pixels: Uint8Array;
}

export interface RenderedBrowser {
  authenticationIntent?(): Promise<PreviewAuthCapturedIntent | null>;
  completeAuthentication?(
    signal: PreviewAuthSignal,
    guard?: PreviewGuestCompletionGuard,
  ): Promise<void>;
  frames(listener: (frame: RenderedBrowserVideoFrame) => void): () => void;
  capture(): Promise<Uint8Array>;
  input(event: RenderedBrowserInputEvent): Promise<void>;
  close(): Promise<void>;
}

const MAX_FRAME_BYTES = 1024 * 1024;
const MIN_WIDTH = 320;
const MAX_WIDTH = 1920;
const MIN_HEIGHT = 240;
const MAX_HEIGHT = 1080;

function validInput(input: RenderedBrowserInput): boolean {
  return (
    Number.isInteger(input.port) &&
    input.port >= 1 &&
    input.port <= 65535 &&
    Number.isInteger(input.width) &&
    input.width >= MIN_WIDTH &&
    input.width <= MAX_WIDTH &&
    Number.isInteger(input.height) &&
    input.height >= MIN_HEIGHT &&
    input.height <= MAX_HEIGHT &&
    !input.signal.aborted
  );
}

/**
 * Runs untrusted app code in a hidden, nonpersistent Electron partition. It
 * receives only the daemon-resolved loopback port; credentials and preview
 * tokens remain in the daemon and never enter this page. CDP input targets this
 * webContents without focusing the owner's desktop or injecting OS input.
 */
export async function openRenderedBrowser(input: RenderedBrowserInput): Promise<RenderedBrowser> {
  if (!validInput(input)) throw new Error("PREVIEW_ACCESS_DENIED");
  const origin = `http://127.0.0.1:${input.port}`;
  const initialUrl =
    input.initialPath === undefined
      ? origin
      : resolvePreviewNavigationUrl(origin, input.initialPath);
  const socketOrigin = `ws://127.0.0.1:${input.port}`;
  const partition = `amble-rendered-preview-${randomBytes(16).toString("hex")}`;
  const profile = session.fromPartition(partition);
  profile.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  profile.setPermissionCheckHandler(() => false);
  const allowedResource = (raw: string) => {
    try {
      const url = new URL(raw);
      if (url.protocol === "data:" || raw === "about:blank") return true;
      if (url.protocol === "blob:") return url.origin === origin;
      return url.origin === origin || url.origin === socketOrigin;
    } catch {
      return false;
    }
  };
  // Capture includes subframes. Block every cross-origin request before an app
  // can render a localhost admin page or fetch a different service into a frame.
  profile.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: !allowedResource(details.url) });
  });
  const window = new BrowserWindow({
    show: false,
    width: input.width,
    height: input.height,
    paintWhenInitiallyHidden: true,
    webPreferences: {
      preload: previewAuthDispatchPreloadPath,
      partition,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      offscreen: { useSharedTexture: false },
    },
  });
  const contents = window.webContents;
  const authentication = new PreviewGuestAuthentication(
    contents,
    origin,
    createPreviewAuthDispatchPort(contents),
  );
  contents.setUserAgent(`${contents.getUserAgent()} ${PREVIEW_AUTH_USER_AGENT}`);
  let closed = false;
  const frameListeners = new Set<(frame: RenderedBrowserVideoFrame) => void>();
  contents.setFrameRate(30);
  const onPaint = (_event: unknown, _dirty: unknown, image: Electron.NativeImage) => {
    if (closed || input.signal.aborted || frameListeners.size === 0) return;
    const { width, height } = image.getSize();
    if (width < 1 || height < 1 || width > MAX_WIDTH || height > MAX_HEIGHT) return;
    const pixels = image.toBitmap({ scaleFactor: 1 });
    if (pixels.byteLength !== width * height * 4) return;
    const frame = { width, height, pixels: new Uint8Array(pixels) };
    for (const listener of frameListeners) listener(frame);
  };
  contents.on("paint", onPaint);
  const alive = () => {
    if (closed || input.signal.aborted || window.isDestroyed())
      throw new Error("PREVIEW_ACCESS_REVOKED");
  };
  const close = async () => {
    if (closed) return;
    closed = true;
    authentication.close();
    frameListeners.clear();
    contents.removeListener("paint", onPaint);
    input.signal.removeEventListener("abort", onAbort);
    if (contents.debugger.isAttached()) contents.debugger.detach();
    if (!window.isDestroyed()) window.destroy();
    profile.webRequest.onBeforeRequest(null);
    profile.setPermissionRequestHandler(null);
    profile.setPermissionCheckHandler(null);
    await profile.clearStorageData().catch(() => undefined);
  };
  const onAbort = () => {
    void close();
  };
  input.signal.addEventListener("abort", onAbort, { once: true });
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  contents.on("will-navigate", (event, url) => {
    if (authentication.intercept(url)) {
      event.preventDefault();
      return;
    }
    try {
      if (new URL(url).origin === origin) return;
    } catch {
      /* malformed navigation fails closed */
    }
    event.preventDefault();
  });
  contents.on("will-redirect", (event, url, _inPlace, mainFrame) => {
    if (authentication.intercept(url, mainFrame !== false)) {
      event.preventDefault();
      return;
    }
    try {
      if (new URL(url).origin === origin) return;
    } catch {
      /* malformed navigation fails closed */
    }
    event.preventDefault();
  });
  contents.on("did-start-navigation", (_event, url, sameDocument, mainFrame) => {
    if (mainFrame && !sameDocument && !parsePreviewAuthIntent(url, origin))
      authentication.documentChanged();
  });
  contents.once("render-process-gone", () => {
    void close();
  });
  try {
    if (input.engineCookie)
      await profile.cookies.set({
        url: origin,
        name: input.engineCookie.name,
        value: input.engineCookie.value,
        httpOnly: true,
        sameSite: "strict",
      });
    await contents.loadURL(initialUrl);
    alive();
    // Host interface zoom applies to newly created windows. Preview coordinates
    // describe the captured viewport, so its guest must retain a 1:1 CSS scale.
    contents.setZoomFactor(1);
    contents.debugger.attach();
    alive();
  } catch {
    await close();
    throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
  }
  const coordinates = (x: number, y: number) => {
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      x < 0 ||
      y < 0 ||
      x > input.width ||
      y > input.height
    )
      throw new Error("PREVIEW_ACCESS_DENIED");
    return { x, y };
  };
  let pressedButton: "left" | "right" | null = null;
  const keyboard = new RenderedBrowserKeyboard();
  const pointerInput = async (event: Extract<RenderedBrowserInputEvent, { kind: "pointer" }>) => {
    const point = coordinates(event.x, event.y);
    const button = event.button ?? pressedButton ?? "left";
    let buttons = 0;
    if (event.action === "down") buttons = button === "right" ? 2 : 1;
    else if (event.action !== "up") {
      if (pressedButton === "right") buttons = 2;
      else if (pressedButton === "left") buttons = 1;
    }
    let type = "mouseReleased";
    if (event.action === "move") type = "mouseMoved";
    else if (event.action === "down") type = "mousePressed";
    await contents.debugger.sendCommand("Input.dispatchMouseEvent", {
      type,
      ...point,
      button: event.action === "move" ? "none" : button,
      buttons,
      clickCount: event.action === "move" ? 0 : 1,
    });
    if (event.action === "down") pressedButton = button;
    if (event.action === "up") pressedButton = null;
  };
  return {
    authenticationIntent: () => authentication.intent(),
    completeAuthentication: (signal, guard) =>
      authentication.complete(signal, {
        ...guard,
        assertCurrent() {
          alive();
          guard?.assertCurrent?.();
        },
      }),
    frames(listener) {
      alive();
      frameListeners.add(listener);
      contents.invalidate();
      return () => {
        frameListeners.delete(listener);
      };
    },
    async capture() {
      // Chromium can finish navigation before its first hidden offscreen paint.
      // A capture in that gap has thrown UnknownVizError on Windows Electron.
      for (let attempt = 0; attempt < 6; attempt++) {
        alive();
        try {
          const image = await contents.capturePage(undefined, { stayHidden: true });
          alive();
          const bytes = image.toJPEG(72);
          if (bytes.length === 0 || bytes.length > MAX_FRAME_BYTES)
            throw new Error("PREVIEW_BUFFER_LIMIT");
          return new Uint8Array(bytes);
        } catch (error) {
          alive();
          if (error instanceof Error && error.message === "PREVIEW_BUFFER_LIMIT") throw error;
          if (attempt === 5) throw new Error("PREVIEW_CLIENT_UNAVAILABLE", { cause: error });
          try {
            await delay(100, undefined, { signal: input.signal });
          } catch {
            alive();
            throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
          }
        }
      }
      throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
    },
    async input(event) {
      alive();
      if (event.kind === "pointer") {
        await pointerInput(event);
      } else if (event.kind === "scroll") {
        const point = coordinates(event.x, event.y);
        if (
          !Number.isFinite(event.deltaX) ||
          !Number.isFinite(event.deltaY) ||
          Math.abs(event.deltaX) > 4096 ||
          Math.abs(event.deltaY) > 4096
        )
          throw new Error("PREVIEW_ACCESS_DENIED");
        await contents.debugger.sendCommand("Input.dispatchMouseEvent", {
          type: "mouseWheel",
          ...point,
          deltaX: event.deltaX,
          deltaY: event.deltaY,
        });
      } else if (event.kind === "text") {
        if (!event.text || event.text.length > 4096) throw new Error("PREVIEW_ACCESS_DENIED");
        await contents.debugger.sendCommand("Input.insertText", { text: event.text });
      } else {
        if (event.key.length > 64 || event.code.length > 64 || !event.key || !event.code)
          throw new Error("PREVIEW_ACCESS_DENIED");
        await contents.debugger.sendCommand("Input.dispatchKeyEvent", keyboard.event(event));
      }
      alive();
    },
    close,
  };
}
