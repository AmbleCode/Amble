import { SongRunAuditSessionRequestSchema } from "@getpaseo/protocol/song-run-audit";
import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";

/** Request frames larger than this are invalid; a query is a handful of small filters. */
export const SONG_RUN_AUDIT_MAX_REQUEST_BYTES = 4096;

/** Raw-frame gate: owner authority precedes payload validation and diagnostic projection. */
export function rejectBotsRunAuditFrame(
  raw: { type?: string; message?: { type?: string; requestId?: unknown } } | null,
  ports: { ownerAllowed(): boolean; emit(message: SessionOutboundMessage): void },
): boolean {
  if (raw?.type !== "session" || raw.message?.type !== "song.run-audit.request") return false;
  let code: "SONG_RUN_AUDIT_DENIED" | "SONG_RUN_AUDIT_INVALID";
  if (!ports.ownerAllowed()) code = "SONG_RUN_AUDIT_DENIED";
  else if (
    Buffer.byteLength(JSON.stringify(raw.message)) > SONG_RUN_AUDIT_MAX_REQUEST_BYTES ||
    !SongRunAuditSessionRequestSchema.safeParse(raw.message).success
  )
    code = "SONG_RUN_AUDIT_INVALID";
  else return false;
  const id = raw.message.requestId;
  if (typeof id === "string" && id.length > 0 && id.length <= 200)
    ports.emit({
      type: "rpc_error",
      payload: { requestId: id, requestType: "song.run-audit.request", code, error: code },
    });
  return true;
}
