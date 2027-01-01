import { fromAmbleWire } from "@getpaseo/protocol/amble-wire-names";
import {
  PREVIEW_CREDIT_WINDOW,
  PREVIEW_FRAME_BYTES,
  PreviewCreditSchema,
} from "@getpaseo/protocol/client-preview";
import { decodeLatin1 } from "./latin1";

export interface HostedByteChannel {
  send(data: string | ArrayBuffer): Promise<void>;
  message(listener: (data: string | ArrayBuffer) => void): () => void;
  closed(listener: (code: number) => void): () => void;
  close(): void;
}

export interface HostedHttpRequest {
  method: string;
  path: string;
  headers: readonly (readonly [string, string])[];
  body?: Uint8Array;
  /** Only the trusted per-viewer parent jar may supply this, never app messages. */
  cookie?: string;
}

export interface HostedHttpHead {
  status: number;
  headers: [string, string][];
}

export interface HostedHttpSink {
  head(value: HostedHttpHead): Promise<void> | void;
  data(bytes: Uint8Array): Promise<void> | void;
}

const encoder = new TextEncoder();
const MAX_HEADER_BYTES = 64 * 1024;
const MAX_REQUEST_BODY_BYTES = 16 * 1024 * 1024;
const CRLF = encoder.encode("\r\n");

function joined(a: Uint8Array, b: Uint8Array) {
  const result = new Uint8Array(a.length + b.length);
  result.set(a);
  result.set(b, a.length);
  return result;
}

function indexOf(bytes: Uint8Array, needle: Uint8Array) {
  outer: for (let i = 0; i <= bytes.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) if (bytes[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}

function requestBytes(input: HostedHttpRequest) {
  if (
    !/^[A-Z]{1,12}$/.test(input.method) ||
    !input.path.startsWith("/") ||
    Array.from(input.path).some((character) => {
      const code = character.charCodeAt(0);
      return code <= 0x20 || code === 0x7f;
    })
  )
    throw new Error("PREVIEW_ACCESS_DENIED");
  if ((input.body?.byteLength ?? 0) > MAX_REQUEST_BODY_BYTES)
    throw new Error("PREVIEW_BUFFER_LIMIT");
  const headers = input.headers.flatMap(([rawName, value]) => {
    const name = rawName.toLowerCase();
    if (
      !/^[a-z0-9-]{1,80}$/.test(name) ||
      value.includes("\r") ||
      value.includes("\n") ||
      value.includes("\0") ||
      value.length > 8192
    )
      throw new Error("PREVIEW_ACCESS_DENIED");
    if (
      [
        "connection",
        "host",
        "content-length",
        "transfer-encoding",
        "upgrade",
        "proxy-authorization",
        "proxy-connection",
        "keep-alive",
        "te",
        "trailer",
        "cookie",
        "accept-encoding",
      ].includes(name)
    )
      return [];
    return [`${name}: ${value}`];
  });
  if (input.cookie) {
    if (
      input.cookie.length > 8192 ||
      input.cookie.includes("\r") ||
      input.cookie.includes("\n") ||
      input.cookie.includes("\0")
    )
      throw new Error("PREVIEW_ACCESS_DENIED");
    headers.push(`cookie: ${input.cookie}`);
  }
  headers.push("accept-encoding: identity");
  headers.push(
    "host: localhost",
    "connection: close",
    `content-length: ${input.body?.byteLength ?? 0}`,
  );
  const head = encoder.encode(
    `${input.method} ${input.path} HTTP/1.1\r\n${headers.join("\r\n")}\r\n\r\n`,
  );
  if (head.byteLength > MAX_HEADER_BYTES) throw new Error("PREVIEW_BUFFER_LIMIT");
  return joined(head, input.body ?? new Uint8Array());
}

/** One HTTP request on one host-authorized preview stream, including bounded credit flow. */
export async function streamHostedHttp(
  channel: HostedByteChannel,
  input: HostedHttpRequest,
  sink: HostedHttpSink,
  signal?: AbortSignal,
): Promise<void> {
  const outbound = requestBytes(input);
  let buffer = new Uint8Array();
  let phase:
    | "headers"
    | "length"
    | "chunk-size"
    | "chunk-body"
    | "trailers"
    | "close-body"
    | "done" = "headers";
  let remaining = 0;
  let sentUncredited = 0;
  let wakeCredit: (() => void) | undefined;
  let finished = false;
  let settle: (error?: Error) => void = () => {};
  const completed = new Promise<void>((resolve, reject) => {
    settle = (error) => (error ? reject(error) : resolve());
  });
  const finish = (error?: Error) => {
    if (finished) return;
    finished = true;
    wakeCredit?.();
    settle(error);
  };
  const take = (count: number) => {
    const value = buffer.slice(0, count);
    buffer = buffer.slice(count);
    return value;
  };
  const readLine = () => {
    const end = indexOf(buffer, CRLF);
    if (end < 0) return null;
    const line = decodeLatin1(take(end));
    take(2);
    return line;
  };
  const feed = async (frame: Uint8Array) => {
    buffer = joined(buffer, frame);
    for (;;) {
      if (finished) break;
      if (phase === "headers") {
        const end = indexOf(buffer, encoder.encode("\r\n\r\n"));
        if ((end < 0 && buffer.length > MAX_HEADER_BYTES) || end > MAX_HEADER_BYTES)
          throw new Error("PREVIEW_BUFFER_LIMIT");
        if (end < 0) return;
        const raw = decodeLatin1(take(end));
        take(4);
        const lines = raw.split("\r\n");
        const match = /^HTTP\/1\.[01] ([1-5]\d\d)(?: .*)?$/.exec(lines.shift() ?? "");
        if (!match) throw new Error("PREVIEW_FRAME_DENIED");
        const status = Number(match[1]);
        const headers: [string, string][] = [];
        for (const line of lines) {
          const colon = line.indexOf(":");
          if (colon <= 0 || !/^[!#$%&'*+.^_`|~0-9a-zA-Z-]+$/.test(line.slice(0, colon)))
            throw new Error("PREVIEW_FRAME_DENIED");
          headers.push([line.slice(0, colon).toLowerCase(), line.slice(colon + 1).trim()]);
        }
        if (status < 200) continue;
        await sink.head({ status, headers });
        const transfer = headers.find(([name]) => name === "transfer-encoding")?.[1].toLowerCase();
        const length = headers.find(([name]) => name === "content-length")?.[1];
        if (input.method === "HEAD" || status === 204 || status === 304) {
          phase = "done";
          finish();
          return;
        }
        if (transfer?.split(",").at(-1)?.trim() === "chunked") phase = "chunk-size";
        else if (length !== undefined) {
          if (!/^(0|[1-9]\d*)$/.test(length)) throw new Error("PREVIEW_FRAME_DENIED");
          remaining = Number(length);
          if (!Number.isSafeInteger(remaining)) throw new Error("PREVIEW_FRAME_DENIED");
          phase = "length";
          if (remaining === 0) {
            phase = "done";
            finish();
            return;
          }
        } else phase = "close-body";
      } else if (phase === "length" || phase === "chunk-body") {
        if (buffer.length === 0) return;
        const count = Math.min(remaining, buffer.length);
        if (count > 0) await sink.data(take(count));
        remaining -= count;
        if (remaining > 0) return;
        if (phase === "length") {
          phase = "done";
          finish();
          return;
        }
        if (buffer.length < 2) return;
        if (buffer[0] !== 13 || buffer[1] !== 10) throw new Error("PREVIEW_FRAME_DENIED");
        take(2);
        phase = "chunk-size";
      } else if (phase === "chunk-size") {
        const line = readLine();
        if (line === null) return;
        const size = line.split(";", 1)[0];
        if (!/^[a-fA-F0-9]{1,12}$/.test(size)) throw new Error("PREVIEW_FRAME_DENIED");
        remaining = Number.parseInt(size, 16);
        phase = remaining === 0 ? "trailers" : "chunk-body";
      } else if (phase === "trailers") {
        const line = readLine();
        if (line === null) return;
        if (line === "") {
          phase = "done";
          finish();
          return;
        }
        if (line.length > MAX_HEADER_BYTES) throw new Error("PREVIEW_BUFFER_LIMIT");
      } else if (phase === "close-body") {
        if (buffer.length > 0) await sink.data(take(buffer.length));
        return;
      } else return;
    }
  };
  let pending = Promise.resolve();
  const offMessage = channel.message((data) => {
    if (finished) return;
    if (typeof data === "string") {
      try {
        if (data === JSON.stringify({ type: "lyre.preview.revoked" }))
          throw new Error("PREVIEW_ACCESS_REVOKED");
        const credit = PreviewCreditSchema.parse(fromAmbleWire(JSON.parse(data)));
        if (credit.bytes > sentUncredited) throw new Error("PREVIEW_CREDIT_DENIED");
        sentUncredited -= credit.bytes;
        wakeCredit?.();
      } catch (error) {
        finish(error instanceof Error ? error : new Error("PREVIEW_FRAME_DENIED"));
      }
      return;
    }
    if (
      !(data instanceof ArrayBuffer) ||
      data.byteLength === 0 ||
      data.byteLength > PREVIEW_FRAME_BYTES
    ) {
      finish(new Error("PREVIEW_FRAME_DENIED"));
      return;
    }
    pending = pending
      .then(async () => {
        await feed(new Uint8Array(data));
        if (!finished)
          await channel.send(
            JSON.stringify({ type: "lyre.preview.credit", bytes: data.byteLength }),
          );
        return undefined;
      })
      .catch((error) => finish(error instanceof Error ? error : new Error("PREVIEW_FRAME_DENIED")));
  });
  const offClose = channel.closed(() => {
    void pending.then(() => {
      if (phase === "close-body") finish();
      else if (phase !== "done") finish(new Error("PREVIEW_DISCONNECTED"));
      return undefined;
    });
  });
  const abort = () => finish(new Error("PREVIEW_DISCONNECTED"));
  signal?.addEventListener("abort", abort, { once: true });
  try {
    for (let offset = 0; offset < outbound.length; offset += PREVIEW_FRAME_BYTES) {
      if (finished) break;
      const chunk = outbound.slice(offset, offset + PREVIEW_FRAME_BYTES);
      while (sentUncredited + chunk.length > PREVIEW_CREDIT_WINDOW) {
        if (finished) break;
        await new Promise<void>((resolve) => {
          wakeCredit = resolve;
        });
        wakeCredit = undefined;
      }
      if (finished) break;
      sentUncredited += chunk.length;
      await channel.send(chunk.buffer);
    }
    await completed;
  } finally {
    signal?.removeEventListener("abort", abort);
    offMessage();
    offClose();
    channel.close();
  }
}
