import { Buffer } from "buffer";
import { fileMediaResponse } from "@getpaseo/protocol/file-media";
import type { VideoStreamSource } from "./stream-source";

/** Answer one bounded loopback HTTP request; the native port owns socket lifetime/backpressure. */
export async function serveVideoStream(input: {
  request: string;
  uri: string;
  source: VideoStreamSource;
  active(): boolean;
  write(bytes: Uint8Array): Promise<void>;
}) {
  const url = new URL(input.uri);
  const lines = input.request.split("\r\n");
  const request = /^(GET|HEAD) (\S+) HTTP\/1\.[01]$/.exec(lines.shift() ?? "");
  const headers = new Map<string, string>();
  for (const line of lines) {
    if (!line) break;
    const separator = line.indexOf(":");
    if (separator < 1 || headers.has(line.slice(0, separator).toLowerCase()))
      throw new Error("DOWNLOAD_DENIED");
    headers.set(line.slice(0, separator).toLowerCase(), line.slice(separator + 1).trim());
  }
  if (
    !request ||
    request[2] !== url.pathname ||
    headers.get("host") !== url.host ||
    headers.has("transfer-encoding") ||
    (headers.has("content-length") && headers.get("content-length") !== "0")
  )
    throw new Error("DOWNLOAD_DENIED");
  const head = fileMediaResponse(input.source.size, headers.get("range") ?? null);
  const reason = { 200: "OK", 206: "Partial Content", 416: "Range Not Satisfiable" };
  const response = [
    `HTTP/1.1 ${head.status} ${reason[head.status as keyof typeof reason]}`,
    `Content-Type: ${input.source.mimeType}`,
    `Content-Length: ${head.length}`,
    "Accept-Ranges: bytes",
    "Cache-Control: no-store",
    "Connection: close",
    ...(head.contentRange ? [`Content-Range: ${head.contentRange}`] : []),
    "",
    "",
  ].join("\r\n");
  if (!input.active()) return;
  await input.write(Buffer.from(response));
  if (request[1] === "HEAD" || head.status === 416) return;
  let offset = head.start;
  const end = offset + head.length;
  while (offset < end && input.active()) {
    const bytes = await input.source.read(offset, Math.min(64 * 1024, end - offset));
    if (!input.active()) return;
    await input.write(bytes);
    offset += bytes.length;
  }
}
