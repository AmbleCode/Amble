import {
  installStudioBrowserBoot,
  type StudioBootWindow,
  type StudioWebviewApi,
} from "../../../app/src/features/app-development/vscode-studio";
import { createStudioTransportFactory, studioTransportUrl } from "../studio-connection/browser";
import { isStudioNativeMessageSource, captureStudioFrameOwner } from "./message-source";

declare function acquireVsCodeApi(): StudioWebviewApi;

// This file is the external bootstrap entry, bundled separately from Expo. It is
// not exported by the extension's Node entry and never imports vscode or Node.
const element = document.getElementById("amble-studio-boot");
// Capture this receiver's DOM intrinsics before any app/project script loads.
const ownsFrame = captureStudioFrameOwner(Document.prototype, HTMLIFrameElement.prototype);
if (
  !element?.dataset.sessionId ||
  !element.dataset.scripts ||
  !element.dataset.nonce ||
  !element.dataset.resourceRoot
) {
  throw Object.assign(new Error("Studio boot resources are unavailable."), {
    code: "AMBLE_STUDIO_BOOT_FAILED",
  });
}
const scripts: unknown = JSON.parse(element.dataset.scripts);
if (
  !Array.isArray(scripts) ||
  !scripts.length ||
  scripts.some((src) => typeof src !== "string" || new URL(src).protocol !== "https:")
) {
  throw Object.assign(new Error("Studio boot resources are invalid."), {
    code: "AMBLE_STUDIO_BOOT_FAILED",
  });
}
const nonce = element.dataset.nonce;
const resourceRoot = new URL(element.dataset.resourceRoot);
if (
  resourceRoot.protocol !== "https:" ||
  resourceRoot.search ||
  resourceRoot.hash ||
  resourceRoot.username ||
  resourceRoot.password
) {
  throw Object.assign(new Error("Studio resource root is invalid."), {
    code: "AMBLE_STUDIO_BOOT_FAILED",
  });
}
Object.defineProperty(globalThis, "__AMBLE_STUDIO_RESOURCE_ROOT__", {
  value: resourceRoot.href.replace(/\/$/u, ""),
  writable: false,
  configurable: false,
});
const boot = installStudioBrowserBoot({
  target: window as Window & StudioBootWindow,
  sessionId: element.dataset.sessionId,
  api: acquireVsCodeApi(),
  createTransport(identity, api, subscribe) {
    return {
      url: studioTransportUrl(identity),
      transportFactory: createStudioTransportFactory({
        identity,
        postMessage: (message) => api.postMessage(message), // oxlint-disable-line unicorn/require-post-message-target-origin -- acquireVsCodeApi() port; not Window.postMessage.
        subscribe,
      }),
    };
  },
  subscribeMessage(listener) {
    const receive = (event: MessageEvent<unknown>) => {
      // VS Code dispatches host messages on this window. Sandboxed project frames
      // must never drive application boot or the admitted transport.
      if (!isStudioNativeMessageSource(event.source, window, event.origin, ownsFrame)) return;
      listener(event.data);
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  },
  async loadApp(context) {
    for (const src of scripts as string[]) {
      if (context.isDisposed()) return;
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement("script");
        script.nonce = nonce;
        script.src = src;
        script.async = false;
        script.addEventListener("load", () => resolve(), { once: true });
        script.addEventListener("error", () => reject(new Error("AMBLE_STUDIO_BOOT_FAILED")), {
          once: true,
        });
        document.body.appendChild(script);
      });
    }
  },
  onFailure(code) {
    const root = document.getElementById("root");
    if (root) {
      root.setAttribute("role", "alert");
      root.textContent = `Amble could not load its bundled client (${code}). Close and reopen Studio.`;
    }
  },
});
window.addEventListener("pagehide", () => boot.dispose(), { once: true });
