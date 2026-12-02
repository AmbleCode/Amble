export type ElementInspectorRuntime = "electron" | "web" | "native";

/**
 * Which preview transport the surface currently uses.
 * - `electron-webview`: a resident <webview> the app can execute script in.
 * - `sandboxed-iframe`: the web client's cross-origin private-loopback iframe.
 * - `native-webview`: the phone's native private viewer (no injection API).
 * - `private-viewer`: an admitted remote/private guest the host does not expose.
 * - `none`: no guest is mounted on the surface.
 */
export type ElementInspectorTransport =
  | "electron-webview"
  | "sandboxed-iframe"
  | "native-webview"
  | "private-viewer"
  | "none";

export interface ElementInspectorSurface {
  runtime: ElementInspectorRuntime;
  hasGuest: boolean;
  privateRemote: boolean;
}

export type ElementInspectorSupport =
  | { supported: true; transport: ElementInspectorTransport }
  | {
      supported: false;
      transport: ElementInspectorTransport;
      code: typeof ELEMENT_INSPECTOR_UNSUPPORTED_CODE;
      message: string;
    };

export const ELEMENT_INSPECTOR_UNSUPPORTED_CODE = "ELEMENT_INSPECTOR_UNSUPPORTED";

/**
 * Shown when a surface cannot cooperate. Element inspection needs a transport
 * that will run the selection overlay inside the guest; a sandboxed iframe or a
 * native viewer cannot, so the feature says so instead of failing silently.
 */
export const ELEMENT_INSPECTOR_UNSUPPORTED_MESSAGE = "Not supported by this preview transport.";

function unsupportedTransport(surface: ElementInspectorSurface): ElementInspectorTransport {
  if (surface.privateRemote) return "private-viewer";
  if (surface.runtime === "web") return "sandboxed-iframe";
  if (surface.runtime === "native") return "native-webview";
  return "none";
}

export function resolveElementInspectorSupport(
  surface: ElementInspectorSurface,
): ElementInspectorSupport {
  if (surface.runtime === "electron" && surface.hasGuest && !surface.privateRemote) {
    return { supported: true, transport: "electron-webview" };
  }
  return {
    supported: false,
    transport: unsupportedTransport(surface),
    code: ELEMENT_INSPECTOR_UNSUPPORTED_CODE,
    message: ELEMENT_INSPECTOR_UNSUPPORTED_MESSAGE,
  };
}
