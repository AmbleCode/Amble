// A TabContents backed by a DevTools connection to the real-profile browser, so the existing
// browser_* automation service drives it unchanged.
import type {
  BrowserAutomationConsoleLogEntry,
  BrowserAutomationDialogEvent,
} from "@getpaseo/protocol/browser-automation/rpc-schemas";
import { CdpSessionQueue } from "../browser-automation/index.js";
import {
  dialogAcceptValue,
  handledDialogEvent,
  MAX_DIALOGS_PER_COMMAND,
} from "../browser-automation/index.js";
import type { TabContents, TabImage } from "../browser-automation/index.js";

// One opaque pixel: a real browser paints an opaque background, so its screenshots always count as
// painted. This avoids decoding a PNG only to learn what the browser already guarantees.
const OPAQUE_PIXEL = Uint8Array.of(0, 0, 0, 255);

function cdpImage(png: Uint8Array): TabImage {
  return { toPNG: () => png, getSize: () => pngSize(png), toBitmap: () => OPAQUE_PIXEL };
}
import type { IsolatedKeyboardInputEvent } from "../browser-automation/index.js";
import type { CdpConnection } from "./cdp-connection.js";

const MAX_CONSOLE_MESSAGES = 200;
const NAVIGATION_TIMEOUT_MS = 20_000;

interface KeySpec {
  key: string;
  code: string;
  vk: number;
}

// Electron-style key names (what trusted-input emits) to DevTools key events.
const KEYS: Record<string, KeySpec> = {
  Enter: { key: "Enter", code: "Enter", vk: 13 },
  Tab: { key: "Tab", code: "Tab", vk: 9 },
  Escape: { key: "Escape", code: "Escape", vk: 27 },
  Backspace: { key: "Backspace", code: "Backspace", vk: 8 },
  Delete: { key: "Delete", code: "Delete", vk: 46 },
  Space: { key: " ", code: "Space", vk: 32 },
  Up: { key: "ArrowUp", code: "ArrowUp", vk: 38 },
  Down: { key: "ArrowDown", code: "ArrowDown", vk: 40 },
  Left: { key: "ArrowLeft", code: "ArrowLeft", vk: 37 },
  Right: { key: "ArrowRight", code: "ArrowRight", vk: 39 },
  Home: { key: "Home", code: "Home", vk: 36 },
  End: { key: "End", code: "End", vk: 35 },
  PageUp: { key: "PageUp", code: "PageUp", vk: 33 },
  PageDown: { key: "PageDown", code: "PageDown", vk: 34 },
};

function keySpec(keyCode: string): KeySpec {
  const known = KEYS[keyCode];
  if (known) return known;
  const upper = keyCode.length === 1 ? keyCode.toUpperCase() : keyCode;
  let code = keyCode;
  if (/^[A-Z]$/.test(upper)) code = `Key${upper}`;
  else if (/^[0-9]$/.test(upper)) code = `Digit${upper}`;
  return { key: keyCode, code, vk: keyCode.length === 1 ? upper.charCodeAt(0) : 0 };
}

const MODIFIER_BITS: Record<string, number> = { alt: 1, control: 2, ctrl: 2, meta: 4, shift: 8 };

function modifierMask(modifiers: unknown): number {
  if (!Array.isArray(modifiers)) return 0;
  return modifiers.reduce<number>(
    (mask, m) => mask | (typeof m === "string" ? (MODIFIER_BITS[m.toLowerCase()] ?? 0) : 0),
    0,
  );
}

function pngSize(png: Uint8Array): { width: number; height: number } {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

export interface CdpTab {
  contents: TabContents;
  dispose(): void;
}

export async function createCdpTab(input: {
  id: number;
  connection: CdpConnection;
  onClosed?: () => void;
}): Promise<CdpTab> {
  const { connection } = input;
  const queue = new CdpSessionQueue();
  const consoleMessages: BrowserAutomationConsoleLogEntry[] = [];
  const collectors: BrowserAutomationDialogEvent[][] = [];
  const state = {
    url: "about:blank",
    title: "",
    canGoBack: false,
    canGoForward: false,
    loading: false,
  };
  let destroyed = false;
  let loadWaiters: Array<() => void> = [];
  let keyChain: Promise<unknown> = Promise.resolve();

  const send = (method: string, params?: Record<string, unknown>) =>
    queue.run(() => connection.send(method, params ?? {}));

  const refresh = async () => {
    try {
      const history = (await connection.send("Page.getNavigationHistory")) as {
        currentIndex: number;
        entries: Array<{ url: string; title: string }>;
      };
      const current = history.entries[history.currentIndex];
      if (current) {
        state.url = current.url;
        state.title = current.title;
      }
      state.canGoBack = history.currentIndex > 0;
      state.canGoForward = history.currentIndex < history.entries.length - 1;
    } catch {
      // Keep the last known state.
    }
  };

  connection.onEvent((method, params) => {
    switch (method) {
      case "Page.frameNavigated": {
        const frame = params.frame as { url?: string; parentId?: string } | undefined;
        if (frame && !frame.parentId && typeof frame.url === "string") state.url = frame.url;
        break;
      }
      case "Page.navigatedWithinDocument":
        if (typeof params.url === "string") state.url = params.url;
        void refresh();
        break;
      case "Page.frameStartedLoading":
        state.loading = true;
        break;
      case "Page.frameStoppedLoading":
      case "Page.loadEventFired":
        state.loading = false;
        void refresh();
        for (const resolve of loadWaiters.splice(0)) resolve();
        break;
      case "Page.javascriptDialogOpening": {
        const event = handledDialogEvent(params);
        for (const collector of collectors) {
          if (collector.length < MAX_DIALOGS_PER_COMMAND) collector.push(event);
        }
        // An unattended browser must never stall on a dialog, so they are always answered.
        void connection
          .send("Page.handleJavaScriptDialog", { accept: dialogAcceptValue(event.type) })
          .catch(() => {});
        break;
      }
      case "Runtime.consoleAPICalled": {
        const args = Array.isArray(params.args)
          ? (params.args as Array<Record<string, unknown>>)
          : [];
        const message = args
          .map((arg) => String(arg.value ?? arg.description ?? arg.type ?? ""))
          .join(" ");
        consoleMessages.push({
          level: typeof params.type === "string" ? params.type : "log",
          message,
          timestamp: Date.now(),
        });
        if (consoleMessages.length > MAX_CONSOLE_MESSAGES) consoleMessages.shift();
        break;
      }
      default:
    }
  });
  connection.onClose(() => {
    destroyed = true;
    input.onClosed?.();
  });

  await connection.send("Page.enable");
  await connection.send("Runtime.enable");
  await refresh();

  const waitForLoad = () => {
    const loaded = new Promise<void>((resolve) => {
      loadWaiters.push(resolve);
    });
    const timedOut = new Promise<void>((resolve) => {
      setTimeout(resolve, NAVIGATION_TIMEOUT_MS).unref();
    });
    return Promise.race([loaded, timedOut]);
  };

  const contents: TabContents = {
    id: input.id,
    getURL: () => state.url,
    getTitle: () => state.title,
    canGoBack: () => state.canGoBack,
    canGoForward: () => state.canGoForward,
    isLoading: () => state.loading,
    isDestroyed: () => destroyed,
    executeJavaScript: async (code) => {
      const result = (await send("Runtime.evaluate", {
        expression: code,
        awaitPromise: true,
        returnByValue: true,
        userGesture: true,
      })) as {
        result?: { value?: unknown };
        exceptionDetails?: { text?: string; exception?: { description?: string } };
      };
      if (result.exceptionDetails) {
        throw new Error(
          result.exceptionDetails.exception?.description ??
            result.exceptionDetails.text ??
            "Script failed",
        );
      }
      return result.result?.value;
    },
    loadURL: async (url) => {
      const loaded = waitForLoad();
      const result = (await send("Page.navigate", { url })) as { errorText?: string };
      if (result.errorText) throw new Error(result.errorText);
      await loaded;
      await refresh();
    },
    goBack: () => void step(-1),
    goForward: () => void step(1),
    reload: () => void send("Page.reload").catch(() => {}),
    captureFrame: async (signal) => {
      signal.throwIfAborted();
      const shot = (await send("Page.captureScreenshot", { format: "png" })) as { data: string };
      const bytes = new Uint8Array(Buffer.from(shot.data, "base64"));
      return cdpImage(bytes);
    },
    decodePng: (png) => cdpImage(png),
    invalidate: () => {},
    withFrameProduction: (capture) => capture(),
    sendInputEvent: (event: IsolatedKeyboardInputEvent) => {
      keyChain = keyChain.then(() => dispatchKey(event)).catch(() => {});
    },
    insertText: async (text) => {
      await send("Input.insertText", { text });
    },
    getConsoleMessages: () => consoleMessages,
    captureDialogs: async (task) => {
      const collected: BrowserAutomationDialogEvent[] = [];
      collectors.push(collected);
      try {
        return { result: await task(), dialogs: collected };
      } finally {
        collectors.splice(collectors.indexOf(collected), 1);
      }
    },
    sendDebugCommand: (command, params) => send(command, params),
  };

  async function step(delta: -1 | 1) {
    try {
      const history = (await connection.send("Page.getNavigationHistory")) as {
        currentIndex: number;
        entries: Array<{ id: number }>;
      };
      const target = history.entries[history.currentIndex + delta];
      if (target) await connection.send("Page.navigateToHistoryEntry", { entryId: target.id });
    } catch {
      // The service already checked canGoBack/canGoForward.
    }
  }

  async function dispatchKey(event: IsolatedKeyboardInputEvent) {
    const modifiers = modifierMask((event as { modifiers?: unknown }).modifiers);
    const spec = keySpec(String(event.keyCode));
    if (event.type === "char") {
      await send("Input.dispatchKeyEvent", {
        type: "char",
        text: String(event.keyCode),
        modifiers,
      });
      return;
    }
    await send("Input.dispatchKeyEvent", {
      type: event.type === "keyDown" ? "rawKeyDown" : "keyUp",
      key: spec.key,
      code: spec.code,
      windowsVirtualKeyCode: spec.vk,
      modifiers,
    });
  }

  return {
    contents,
    dispose: () => {
      destroyed = true;
      connection.close();
    },
  };
}
