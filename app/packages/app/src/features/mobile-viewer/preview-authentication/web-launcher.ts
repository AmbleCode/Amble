import { isPreviewAuthOrigin } from "@amble/protocol/preview-authentication";
import type { PreviewAuthenticationPort, PreviewAuthLauncher } from "./contracts";
const ID = /^[A-Za-z0-9_-]{32,128}$/;
export const PREVIEW_AUTH_RETURN_PATH = "/preview-auth/return";
export function parsePreviewAuthReturn(raw: string, origin?: string): string | null {
  try {
    if (raw.length > 2048) return null;
    const url = new URL(raw);
    if (url.username || url.password) return null;
    if (origin) {
      if (
        url.origin !== origin ||
        url.pathname !== PREVIEW_AUTH_RETURN_PATH ||
        url.search ||
        !/^#attempt=[A-Za-z0-9_-]{32,128}$/.test(url.hash)
      )
        return null;
      return new URLSearchParams(url.hash.slice(1)).get("attempt");
    }
    if (
      url.protocol !== "amble:" ||
      url.hostname !== "preview-auth" ||
      url.pathname !== "/return" ||
      url.username ||
      url.password ||
      url.port ||
      url.hash ||
      !/^\?attempt=[A-Za-z0-9_-]{32,128}$/.test(url.search)
    )
      return null;
    return url.searchParams.get("attempt");
  } catch {
    return null;
  }
}
export function finishBrowserAuthReturn(
  location: Location,
  history: History,
  Channel = BroadcastChannel,
): boolean {
  const attempt = parsePreviewAuthReturn(location.href, location.origin);
  history.replaceState(null, "", PREVIEW_AUTH_RETURN_PATH);
  if (!attempt) return false;
  const channel = new Channel(`amble.preview-auth.${attempt}`);
  // BroadcastChannel has no Window.postMessage target-origin argument. Keep
  // its sender bound to this exact same-origin, attempt-specific channel.
  const broadcast = channel.postMessage.bind(channel);
  broadcast({ attemptId: attempt });
  channel.close();
  return true;
}
/** Called before Continue so the only window.open occurs synchronously in its gesture. */
export function createPreviewAuthLauncher(
  port: PreviewAuthenticationPort,
  browser?: Window,
): PreviewAuthLauncher {
  return {
    prepare(attemptId, returned) {
      if (!ID.test(attemptId)) throw new Error("PREVIEW_AUTH_CHANGED");
      let closed = false;
      if (port.launch && port.onReturn) {
        const off = port.onReturn((id) => {
          if (!closed && id === attemptId) returned();
        });
        return {
          start: () => port.launch!(attemptId),
          close() {
            closed = true;
            off();
          },
        };
      }
      const owner = browser ?? window;
      const channel = new BroadcastChannel(`amble.preview-auth.${attemptId}`);
      channel.addEventListener("message", (event) => {
        if (
          !closed &&
          event.data &&
          typeof event.data === "object" &&
          Object.keys(event.data).length === 1 &&
          event.data.attemptId === attemptId
        )
          returned();
      });
      return {
        start(raw) {
          if (closed) throw new Error("PREVIEW_AUTH_CHANGED");
          const url = new URL(raw);
          if (!isPreviewAuthOrigin(url.origin)) throw new Error("PREVIEW_AUTH_SETUP_REQUIRED");
          url.searchParams.set(
            "amble_return",
            `${owner.location.origin}${PREVIEW_AUTH_RETURN_PATH}#attempt=${attemptId}`,
          );
          const popup = owner.open("about:blank", "_blank");
          if (!popup) throw new Error("PREVIEW_AUTH_BROWSER_BLOCKED");
          // Retain a handle to detect blocked creation, then remove reverse opener access
          // before external navigation. Return uses the exact same-origin channel.
          popup.opener = null;
          popup.location.replace(url.href);
        },
        close() {
          closed = true;
          channel.close();
        },
      };
    },
  };
}
