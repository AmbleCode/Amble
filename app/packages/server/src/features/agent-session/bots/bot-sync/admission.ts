import { SongBotsSessionRequestSchema } from "@getpaseo/protocol/song-bots";
import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";
import { SONG_BOTS_MAX_BYTES } from "./service.js";

/** Raw-frame gate: owner authority precedes payload validation and diagnostic projection. */
export function rejectBotsFrame(
  raw: { type?: string; message?: { type?: string; requestId?: unknown } } | null,
  ports: { ownerAllowed(): boolean; emit(message: SessionOutboundMessage): void },
): boolean {
  if (raw?.type !== "session" || raw.message?.type !== "song.bots.request") return false;
  let code: "SONG_BOTS_DENIED" | "SONG_BOTS_INVALID" | "SONG_BOTS_LIMIT";
  if (!ports.ownerAllowed()) code = "SONG_BOTS_DENIED";
  else if (Buffer.byteLength(JSON.stringify(raw.message)) > SONG_BOTS_MAX_BYTES)
    code = "SONG_BOTS_LIMIT";
  else if (!SongBotsSessionRequestSchema.safeParse(raw.message).success) code = "SONG_BOTS_INVALID";
  else return false;
  const id = raw.message.requestId;
  if (typeof id === "string" && id.length > 0 && id.length <= 200)
    ports.emit({
      type: "rpc_error",
      payload: {
        requestId: id,
        requestType: "song.bots.request",
        code,
        error: code,
      },
    });
  return true;
}
