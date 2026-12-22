/**
 * Messages that carry elevated input frames between a viewing device and the
 * desktop host, on the SAME direct input channel (`DIRECT_INPUT_CHANNEL`) that
 * ordinary control input uses. The channel is therefore opened only for a
 * control session, and the host checks that session again for every frame.
 *
 * COMPAT(elevatedChannel): every message is one JSON object whose `type` starts
 * with `elevated-`. A host or viewer that does not know them drops them (the
 * host's input schema rejects the object; the viewer's notice parser ignores
 * it). A new viewer therefore asks first with `elevated-open` and treats no
 * answer within its timeout as "absent", keeping today's input path.
 *
 * Frames are the pipe frames of `desktop-elevated-pipe.ts`, base64 encoded.
 * The host relays them without reading them; only the service can.
 */
import { z } from "zod";
import { DIRECT_INPUT_MAX_MESSAGE_LENGTH } from "./remote-desktop.js";

/** Largest raw pipe frame either side carries; a sealed 4096-byte event is 4125. */
export const ELEVATED_CHANNEL_MAX_FRAME_BYTES = 4224;
/** Base64 length of the largest frame: always inside the channel's message limit. */
export const ELEVATED_CHANNEL_MAX_FRAME_CHARS = Math.ceil(ELEVATED_CHANNEL_MAX_FRAME_BYTES / 3) * 4;

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function encodeElevatedBase64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += ALPHABET[(n >> 18) & 63]! + ALPHABET[(n >> 12) & 63]!;
    out += b === undefined ? "=" : ALPHABET[(n >> 6) & 63]!;
    out += c === undefined ? "=" : ALPHABET[n & 63]!;
  }
  return out;
}

/** Strict decode: canonical padding only, bounded; anything else is null. */
export function decodeElevatedBase64(text: string): Uint8Array | null {
  if (
    text.length === 0 ||
    text.length > ELEVATED_CHANNEL_MAX_FRAME_CHARS ||
    text.length % 4 !== 0 ||
    !BASE64.test(text)
  )
    return null;
  const padding = text.endsWith("==") ? 2 : text.endsWith("=") ? 1 : 0;
  const out = new Uint8Array((text.length / 4) * 3 - padding);
  let at = 0;
  for (let i = 0; i < text.length; i += 4) {
    let n = 0;
    for (let j = 0; j < 4; j += 1) {
      const ch = text[i + j]!;
      n = (n << 6) | (ch === "=" ? 0 : ALPHABET.indexOf(ch));
    }
    if (at < out.length) out[at++] = (n >> 16) & 255;
    if (at < out.length) out[at++] = (n >> 8) & 255;
    if (at < out.length) out[at++] = n & 255;
  }
  // Reject non-canonical encodings so one frame has exactly one text form.
  return encodeElevatedBase64(out) === text ? out : null;
}

const Frame = z.string().min(4).max(ELEVATED_CHANNEL_MAX_FRAME_CHARS);

export const ElevatedOpenStatusSchema = z.enum(["opened", "denied", "unavailable", "busy"]);
export type ElevatedOpenStatus = z.infer<typeof ElevatedOpenStatusSchema>;

export const ELEVATED_END_REASONS = [
  "closed",
  /** The service answered an unknown device with ENROLL_PENDING and closed. Not a refusal. */
  "pending",
  "refused",
  "malformed",
  "overload",
  "timeout",
  "replaced",
  "revoked",
] as const;
export const ElevatedEndReasonSchema = z.enum(ELEVATED_END_REASONS);

/** Viewer to host. */
export const ElevatedViewerMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("elevated-open") }).strict(),
  z.object({ type: z.literal("elevated-frame"), frame: Frame }).strict(),
  z.object({ type: z.literal("elevated-close") }).strict(),
]);
export type ElevatedViewerMessage = z.infer<typeof ElevatedViewerMessageSchema>;

/** Host to viewer. */
export const ElevatedHostMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("elevated-open-result"), status: ElevatedOpenStatusSchema }).strict(),
  z.object({ type: z.literal("elevated-frame"), frame: Frame }).strict(),
  z.object({ type: z.literal("elevated-end"), reason: ElevatedEndReasonSchema }).strict(),
]);
export type ElevatedHostMessage = z.infer<typeof ElevatedHostMessageSchema>;

/** Cheap test used before any JSON parse, so ordinary input never pays for this. */
export const isElevatedMessageText = (data: unknown): data is string =>
  typeof data === "string" &&
  data.length <= DIRECT_INPUT_MAX_MESSAGE_LENGTH &&
  data.startsWith('{"type":"elevated-');

function parse<T>(schema: z.ZodType<T>, data: unknown): T | null {
  if (!isElevatedMessageText(data)) return null;
  try {
    const parsed = schema.safeParse(JSON.parse(data));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export const parseElevatedViewerMessage = (data: unknown): ElevatedViewerMessage | null =>
  parse(ElevatedViewerMessageSchema, data);
export const parseElevatedHostMessage = (data: unknown): ElevatedHostMessage | null =>
  parse(ElevatedHostMessageSchema, data);

export const encodeElevatedMessage = (
  message: ElevatedViewerMessage | ElevatedHostMessage,
): string => JSON.stringify(message);

export const elevatedFrameMessage = (
  frame: Uint8Array,
): { type: "elevated-frame"; frame: string } => ({
  type: "elevated-frame",
  frame: encodeElevatedBase64(frame),
});
