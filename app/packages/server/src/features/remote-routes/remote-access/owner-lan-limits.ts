import type { WebSocket } from "ws";
import { MAX_PHYSICAL_SOCKET_BUFFERED_BYTES } from "../../../server/websocket/physical-socket.js";

export const OWNER_ADMISSION_MAX_WIRE_BYTES = 1024 * 1024;
// The existing E2EE channel's wire ceiling, including encryption/base64 overhead.
export const OWNER_SESSION_MAX_WIRE_BYTES = 32 * 1024 * 1024;

/** Keep the small parser/queue budget until the host admits an owner session. */
export function ownerLanMessageLimits(socket: WebSocket) {
  let admitted = false;
  return {
    /** True once the host admitted an owner; past that point a frame burst is paced, not refused. */
    get admitted() {
      return admitted;
    },
    get queuedBytes() {
      return admitted ? MAX_PHYSICAL_SOCKET_BUFFERED_BYTES : OWNER_ADMISSION_MAX_WIRE_BYTES;
    },
    get bufferedBytes() {
      return admitted ? MAX_PHYSICAL_SOCKET_BUFFERED_BYTES : OWNER_ADMISSION_MAX_WIRE_BYTES;
    },
    admitSession() {
      if (admitted) return;
      // ws has no public per-connection limit setter. Confine its receiver seam
      // here and fail closed if its shape or initial limit changes. Updating the
      // parser (rather than only checking completed messages) retains header-time
      // rejection of oversized, including fragmented, unauthenticated messages.
      const receiver = (socket as WebSocket & { _receiver?: { _maxPayload?: number } })._receiver;
      if (
        socket.readyState !== socket.OPEN ||
        receiver?._maxPayload !== OWNER_ADMISSION_MAX_WIRE_BYTES
      ) {
        throw new Error("OWNER_CONNECTION_FAILED");
      }
      receiver._maxPayload = OWNER_SESSION_MAX_WIRE_BYTES;
      admitted = true;
    },
  };
}
