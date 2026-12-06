import { BotsSessionRequestSchema } from "@getpaseo/protocol/bots";
import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";
import { BOTS_MAX_BYTES } from "./service.js";

/** Raw-frame gate: owner authority precedes payload validation and diagnostic projection. */
export function rejectBotsFrame(
  raw: { type?: string; message?: { type?: string; requestId?: unknown } } | null,
  ports: { ownerAllowed(): boolean; emit(message: SessionOutboundMessage): void },
): boolean {
  if (raw?.type !== "session" || raw.message?.type !== "bot.bots.request") return false;
  let code: "BOTS_DENIED" | "BOTS_INVALID" | "BOTS_LIMIT";
  if (!ports.ownerAllowed()) code = "BOTS_DENIED";
  else if (Buffer.byteLength(JSON.stringify(raw.message)) > BOTS_MAX_BYTES) code = "BOTS_LIMIT";
  else if (!BotsSessionRequestSchema.safeParse(raw.message).success) code = "BOTS_INVALID";
  else return false;
  const id = raw.message.requestId;
  if (typeof id === "string" && id.length > 0 && id.length <= 200)
    ports.emit({
      type: "rpc_error",
      payload: {
        requestId: id,
        requestType: "bot.bots.request",
        code,
        error: code,
      },
    });
  return true;
}
