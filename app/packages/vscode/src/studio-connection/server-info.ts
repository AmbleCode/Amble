import {
  ServerInfoStatusPayloadSchema,
  type ServerInfoStatusPayload,
} from "@getpaseo/protocol/messages";
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object";
}
/** Parse only the host's session/status envelope; unsupported raw frames remain transport-owned. */
export function readStudioServerInfo(data: string): ServerInfoStatusPayload | null {
  try {
    const frame: unknown = JSON.parse(data);
    if (!record(frame) || frame.type !== "session") return null;
    const status = frame.message;
    if (!record(status) || status.type !== "status") return null;
    const parsed = ServerInfoStatusPayloadSchema.safeParse(status.payload);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
