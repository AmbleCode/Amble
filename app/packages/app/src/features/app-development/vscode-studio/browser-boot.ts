import {
  STUDIO_CHANNEL,
  STUDIO_VERSION,
  parseStudioHostMessage,
  type StudioHostMessage,
} from "./protocol";
import type { StudioStateApi } from "./storage";
import type { DaemonTransportFactory } from "@getpaseo/client";
import type { StudioBootTransportIdentity } from "./protocol";

export interface StudioWebviewApi extends StudioStateApi {
  postMessage(message: unknown): void;
}
export interface StudioBoot {
  api: StudioWebviewApi;
  initial: Extract<StudioHostMessage, { kind: "initialize" }>;
  subscribe(listener: (message: unknown) => void): () => void;
  dispose(): void;
  createTransport(identity: StudioBootTransportIdentity): {
    url: string;
    transportFactory: DaemonTransportFactory;
  };
  isDisposed(): boolean;
}
export interface StudioBootWindow {
  __AMBLE_STUDIO_BOOT__?: StudioBoot;
}
declare global {
  interface Window {
    __AMBLE_STUDIO_BOOT__?: StudioBoot;
  }
}

/** One-time explicit handoff to parent composition. Never used as a service locator. */
export function takeStudioBoot(target: StudioBootWindow): StudioBoot | null {
  const boot = target.__AMBLE_STUDIO_BOOT__;
  delete target.__AMBLE_STUDIO_BOOT__;
  return boot ?? null;
}

export function installStudioBrowserBoot(input: {
  target: StudioBootWindow;
  sessionId: string;
  api: StudioWebviewApi;
  subscribeMessage(listener: (message: unknown) => void): () => void;
  loadApp(boot: StudioBoot): void | Promise<void>;
  createTransport(
    identity: StudioBootTransportIdentity,
    api: StudioWebviewApi,
    subscribe: StudioBoot["subscribe"],
  ): { url: string; transportFactory: DaemonTransportFactory };
  onFailure(code: "AMBLE_STUDIO_BOOT_FAILED"): void;
}) {
  const listeners = new Set<(message: unknown) => void>();
  let boot: StudioBoot | null = null;
  let disposed = false;
  let unsubscribe: (() => void) | undefined;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    unsubscribe?.();
    listeners.clear();
    if (input.target.__AMBLE_STUDIO_BOOT__ === boot) delete input.target.__AMBLE_STUDIO_BOOT__;
  };
  unsubscribe = input.subscribeMessage((raw) => {
    if (disposed) return;
    const message = parseStudioHostMessage(raw, input.sessionId);
    if (!boot) {
      if (message?.kind === "dispose") {
        dispose();
        return;
      }
      if (message?.kind !== "initialize") return;
      boot = {
        api: input.api,
        initial: message,
        subscribe(listener) {
          if (disposed) return () => {};
          listeners.add(listener);
          // Replays presentation only. Transport frames are never buffered/replayed.
          listener(boot!.initial);
          return () => {
            listeners.delete(listener);
          };
        },
        dispose,
        isDisposed: () => disposed,
        createTransport(identity) {
          return input.createTransport(identity, input.api, boot!.subscribe);
        },
      };
      input.target.__AMBLE_STUDIO_BOOT__ = boot;
      try {
        Promise.resolve(input.loadApp(boot)).catch(() => {
          dispose();
          input.onFailure("AMBLE_STUDIO_BOOT_FAILED");
        });
      } catch {
        dispose();
        input.onFailure("AMBLE_STUDIO_BOOT_FAILED");
      }
      return;
    }
    // Asset loading is asynchronous. Keep latest presentation/selection before
    // the Expo composition subscribes, without buffering raw transport frames.
    if (message?.kind === "visibility")
      boot.initial = { ...boot.initial, visible: message.visible };
    if (message?.kind === "theme") boot.initial = { ...boot.initial, theme: message.theme };
    if (message?.kind === "navigate") boot.initial = { ...boot.initial, route: message.route };
    if (message?.kind === "connection") {
      const { transport: _prior, ...initial } = boot.initial;
      boot.initial = message.transport ? { ...initial, transport: message.transport } : initial;
    }
    // Transport owner validates its separate envelope; child frames are excluded by
    // the DOM listener. Never put host frames into persistence or diagnostics.
    for (const listener of listeners) listener(raw);
    if (message?.kind === "dispose") dispose();
  });
  input.api.postMessage({
    channel: STUDIO_CHANNEL,
    version: STUDIO_VERSION,
    sessionId: input.sessionId,
    kind: "ready",
  }); // oxlint-disable-line unicorn/require-post-message-target-origin -- Injected VS Code webview API; not Window.postMessage.
  return { dispose };
}
