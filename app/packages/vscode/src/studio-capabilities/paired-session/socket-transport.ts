import type { DaemonTransportFactory, PaseoClientConfig } from "@getpaseo/client";
type WebSocketFactory = NonNullable<PaseoClientConfig["webSocketFactory"]>;
/** Node message adapter for the public injected encrypted core; no private SDK import or globals. */
export function createStudioPreviewSocketTransport(
  factory: WebSocketFactory,
): DaemonTransportFactory {
  return ({ url, headers, protocols }) => {
    const socket = factory(url, { headers, protocols });
    socket.binaryType = "arraybuffer";
    if (typeof socket.on !== "function") throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
    const bind = (event: string, listener: (...args: unknown[]) => void) => {
      socket.on!(event, listener);
      return () => {
        if (socket.off) socket.off(event, listener);
        else socket.removeListener?.(event, listener);
      };
    };
    // Closing a connecting Node ws socket can emit an error after owners detach.
    socket.on("error", () => {});
    return {
      send(data) {
        if (socket.readyState !== 1) throw new Error("PREVIEW_DISCONNECTED");
        socket.send(data);
      },
      close(code, reason) {
        socket.close(code, reason);
      },
      onOpen: (listener) => bind("open", listener),
      onError: (listener) => bind("error", listener),
      onClose: (listener) =>
        bind("close", (code, reason) =>
          listener({
            code: typeof code === "number" ? code : 1006,
            reason: typeof reason === "string" ? reason : "",
          }),
        ),
      onMessage: (listener) =>
        bind("message", (data, binary) => {
          const isBinary = binary === true;
          if (typeof data === "string" || data instanceof ArrayBuffer) {
            listener(data, isBinary);
            return;
          }
          if (ArrayBuffer.isView(data)) {
            const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
            listener(isBinary ? bytes.slice().buffer : new TextDecoder().decode(bytes), isBinary);
            return;
          }
          socket.close(1008, "PREVIEW_ACCESS_DENIED");
        }),
    };
  };
}
