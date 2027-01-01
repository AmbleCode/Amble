import type { ChannelInboundImage } from "../../features/chat-agents/channel-agent/index.js";

/**
 * Inbound pictures (ADR-0241). Portions Copyright (c) 2025 Nous Research (MIT):
 * Feishu `_fetch_message_resource` and LINE `fetch_content` pull a message's image through the
 * platform's own authenticated API, with a size cap.
 *
 * Amble adds what a host that runs an agent needs. The address is never taken from the message: the
 * caller builds it from a fixed platform host and a validated id, and the host name is checked again
 * here. No redirect is followed (so a platform cannot bounce the request to another host), the body
 * is cut off at the cap, and the type comes from the bytes, never from a header: only PNG and JPEG
 * pass, which is all the host's image validator accepts. Anything else is `undefined`.
 */
export const INBOUND_IMAGE_MAX_BYTES = 4 * 1_048_576;
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff];

const startsWith = (bytes: Uint8Array, magic: number[]) =>
  bytes.length > magic.length && magic.every((value, index) => bytes[index] === value);

/** The image type of these bytes, by signature. */
export function sniffImage(bytes: Uint8Array): ChannelInboundImage["mimeType"] | undefined {
  if (startsWith(bytes, PNG)) return "image/png";
  if (startsWith(bytes, JPEG)) return "image/jpeg";
  return undefined;
}

export async function fetchInboundImage(
  input: Parameters<typeof fetchInboundBytes>[0],
): Promise<ChannelInboundImage | undefined> {
  const bytes = await fetchInboundBytes(input);
  const mimeType = bytes && sniffImage(bytes);
  return mimeType ? { mimeType, data: Buffer.from(bytes).toString("base64") } : undefined;
}

/** The same guarded download for any type, up to `maxBytes`. */
export async function fetchInboundBytes(input: {
  fetchImpl: typeof fetch;
  /** Built by the adapter from a fixed host and a validated id, never copied from a message. */
  url: string;
  /** The only host this request may go to. */
  host: string;
  headers: Record<string, string>;
  signal: AbortSignal;
  maxBytes?: number;
  timeoutMs?: number;
}): Promise<Uint8Array | undefined> {
  const max = input.maxBytes ?? INBOUND_IMAGE_MAX_BYTES;
  let url: URL;
  try {
    url = new URL(input.url);
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:" || url.hostname !== input.host || url.username || url.password)
    return undefined;
  const signal = AbortSignal.any([input.signal, AbortSignal.timeout(input.timeoutMs ?? 20_000)]);
  try {
    const response = await input.fetchImpl(url.toString(), {
      method: "GET",
      headers: input.headers,
      redirect: "error",
      signal,
    });
    if (!response.ok || !response.body) return undefined;
    const declared = Number(response.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > max) return undefined;
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > max) {
        await reader.cancel();
        return undefined;
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return bytes;
  } catch {
    return undefined;
  }
}
