import type {
  WebSocketFactory,
  WebSocketLike,
} from "@getpaseo/client/internal/daemon-client-transport-types";

type BrowserWebSocket = new (url: string, protocols?: string | string[]) => WebSocketLike;

/**
 * Browser socket factory for a pinned LAN channel.
 *
 * A browser cannot set request headers, so it cannot present the native
 * `Origin` override the host uses to recognize the native channel. Instead it
 * offers a limited LAN proof as a WebSocket subprotocol, using the daemon's
 * existing `paseo.bearer.<token>` format. Preview uses an invitation bearer;
 * owner access uses a time-bound proof derived from the saved pairing. The
 * encrypted admission that follows is unchanged.
 *
 * No token means no subprotocol is offered, which the host refuses exactly as
 * it refuses every browser today. An older host that predates the token sees an
 * ordinary browser upgrade and refuses it, so this never fails open.
 *
 * The global `WebSocket` is used directly rather than a shared factory: a
 * browser accepts only `(url, protocols)`, and a headers argument would be
 * silently dropped, which is exactly the capability this path must not imply.
 */
export function createBrowserLanSocketFactory(
  _kind: "owner-lan-v1" | "preview-lan-v1",
  browserToken?: string,
): WebSocketFactory {
  return (endpoint, options) => {
    const BrowserSocket = (globalThis as { WebSocket?: BrowserWebSocket }).WebSocket;
    if (!BrowserSocket) throw new Error("WebSocket is not available in this runtime");
    const offered = [...(options?.protocols ?? [])];
    if (browserToken) offered.push(`paseo.bearer.${browserToken}`);
    return new BrowserSocket(endpoint, offered.length > 0 ? offered : undefined);
  };
}

export const createPreviewLanSocketFactory = createBrowserLanSocketFactory;
