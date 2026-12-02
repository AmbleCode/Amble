import {
  PlatformFailure,
  record,
  requestJson,
  text,
  type MinimalWebSocket,
} from "./extra-common.js";

/**
 * Feishu / Lark long connection (ADR-0242). Portions Copyright (c) 2025 Nous Research
 * (MIT). The official SDK's websocket client defines the behaviour; the wire
 * protocol was read from the MIT-licensed `@larksuiteoapi/node-sdk` (ws client and its `pbbp2`
 * frame schema) and re-expressed here in original TypeScript, with a small protobuf codec instead of
 * a dependency. No SDK code is copied.
 *
 * The app connects out: POST `/callback/ws/endpoint` with the app id and secret returns a `wss` URL
 * and timing, the socket carries binary `Frame` messages, and every event frame is acknowledged. The
 * connection itself is the authentication, so there is no signature to check; instead the URL the
 * server hands back must be `wss` on the platform's own domain, and an event must carry this app's id.
 */

const DOMAIN_ROOT = { feishu: "feishu.cn", lark: "larksuite.com" } as const;
const METHOD_CONTROL = 0;
const METHOD_DATA = 1;
const MAX_FRAME_BYTES = 1_048_576;
const MAX_PENDING_MESSAGES = 8;
const FRAGMENT_TTL_MS = 10_000;
const MAX_FRAGMENTS = 64;

export interface FeishuHeader {
  key: string;
  value: string;
}
export interface FeishuFrame {
  seqId: bigint;
  logId: bigint;
  service: number;
  method: number;
  headers: FeishuHeader[];
  payload: Uint8Array;
}

function writeVarint(out: number[], input: bigint): void {
  let value = input;
  while (value >= 0x80n) {
    out.push(Number(value & 0x7fn) | 0x80);
    value >>= 7n;
  }
  out.push(Number(value));
}
function writeBytes(out: number[], field: number, bytes: Uint8Array): void {
  writeVarint(out, BigInt((field << 3) | 2));
  writeVarint(out, BigInt(bytes.length));
  for (const byte of bytes) out.push(byte);
}

/** Protobuf `pbbp2.Frame` (fields 1-5 and 8; the encoding and type strings are unused). */
export function encodeFrame(frame: FeishuFrame): Uint8Array {
  const out: number[] = [];
  const encoder = new TextEncoder();
  writeVarint(out, 1n << 3n);
  writeVarint(out, frame.seqId);
  writeVarint(out, (2n << 3n) | 0n);
  writeVarint(out, frame.logId);
  writeVarint(out, (3n << 3n) | 0n);
  writeVarint(out, BigInt(frame.service));
  writeVarint(out, (4n << 3n) | 0n);
  writeVarint(out, BigInt(frame.method));
  for (const header of frame.headers) {
    const inner: number[] = [];
    writeBytes(inner, 1, encoder.encode(header.key));
    writeBytes(inner, 2, encoder.encode(header.value));
    writeBytes(out, 5, Uint8Array.from(inner));
  }
  if (frame.payload.length > 0) writeBytes(out, 8, frame.payload);
  return Uint8Array.from(out);
}

class Reader {
  pos = 0;
  constructor(readonly buf: Uint8Array) {}
  get done() {
    return this.pos >= this.buf.length;
  }
  varint(): bigint {
    let result = 0n;
    let shift = 0n;
    for (let i = 0; i < 10; i += 1) {
      if (this.done) throw new Error("CHANNEL_FEISHU_FRAME_INVALID");
      const byte = this.buf[this.pos++]!;
      result |= BigInt(byte & 0x7f) << shift;
      if ((byte & 0x80) === 0) return result;
      shift += 7n;
    }
    throw new Error("CHANNEL_FEISHU_FRAME_INVALID");
  }
  bytes(): Uint8Array {
    const length = Number(this.varint());
    if (length < 0 || this.pos + length > this.buf.length)
      throw new Error("CHANNEL_FEISHU_FRAME_INVALID");
    const slice = this.buf.subarray(this.pos, this.pos + length);
    this.pos += length;
    return slice;
  }
  skip(wire: number): void {
    if (wire === 0) this.varint();
    else if (wire === 2) this.bytes();
    else if (wire === 1) this.pos += 8;
    else if (wire === 5) this.pos += 4;
    else throw new Error("CHANNEL_FEISHU_FRAME_INVALID");
    if (this.pos > this.buf.length) throw new Error("CHANNEL_FEISHU_FRAME_INVALID");
  }
}

function decodeHeader(buf: Uint8Array): FeishuHeader {
  const reader = new Reader(buf);
  const decoder = new TextDecoder();
  const header = { key: "", value: "" };
  while (!reader.done) {
    const tag = Number(reader.varint());
    if (tag === ((1 << 3) | 2)) header.key = decoder.decode(reader.bytes());
    else if (tag === ((2 << 3) | 2)) header.value = decoder.decode(reader.bytes());
    else reader.skip(tag & 7);
  }
  return header;
}

export function decodeFrame(buf: Uint8Array): FeishuFrame {
  if (buf.length > MAX_FRAME_BYTES) throw new Error("CHANNEL_FEISHU_FRAME_INVALID");
  const reader = new Reader(buf);
  const frame: FeishuFrame = {
    seqId: 0n,
    logId: 0n,
    service: 0,
    method: 0,
    headers: [],
    payload: new Uint8Array(),
  };
  while (!reader.done) {
    const tag = Number(reader.varint());
    switch (tag) {
      case (1 << 3) | 0:
        frame.seqId = reader.varint();
        break;
      case (2 << 3) | 0:
        frame.logId = reader.varint();
        break;
      case (3 << 3) | 0:
        frame.service = Number(reader.varint());
        break;
      case (4 << 3) | 0:
        frame.method = Number(reader.varint());
        break;
      case (5 << 3) | 2:
        if (frame.headers.length < 32) frame.headers.push(decodeHeader(reader.bytes()));
        else reader.bytes();
        break;
      case (8 << 3) | 2:
        frame.payload = reader.bytes();
        break;
      default:
        reader.skip(tag & 7);
    }
  }
  return frame;
}

const headerOf = (frame: FeishuFrame, key: string) =>
  frame.headers.find((header) => header.key === key)?.value;

/** Rebuilds an event that arrived in several frames; bounded in count, size and age. */
function createFragments(now: () => number) {
  const pending = new Map<
    string,
    { parts: (Uint8Array | undefined)[]; at: number; bytes: number }
  >();
  return {
    add(messageId: string, sum: number, seq: number, data: Uint8Array): Uint8Array | undefined {
      if (!Number.isInteger(sum) || !Number.isInteger(seq) || sum < 1 || seq < 0 || seq >= sum)
        return undefined;
      if (sum === 1) return data;
      if (sum > MAX_FRAGMENTS) return undefined;
      for (const [key, entry] of pending)
        if (now() - entry.at > FRAGMENT_TTL_MS) pending.delete(key);
      let entry = pending.get(messageId);
      if (!entry) {
        if (pending.size >= MAX_PENDING_MESSAGES) return undefined;
        entry = {
          parts: Array.from({ length: sum }, (): Uint8Array | undefined => undefined),
          at: now(),
          bytes: 0,
        };
        pending.set(messageId, entry);
      }
      if (entry.parts.length !== sum || entry.parts[seq]) return undefined;
      entry.parts[seq] = data;
      entry.bytes += data.length;
      if (entry.bytes > MAX_FRAME_BYTES) {
        pending.delete(messageId);
        return undefined;
      }
      if (entry.parts.some((part) => part === undefined)) return undefined;
      pending.delete(messageId);
      const merged = new Uint8Array(entry.bytes);
      let offset = 0;
      for (const part of entry.parts) {
        merged.set(part!, offset);
        offset += part!.length;
      }
      return merged;
    },
  };
}

export interface FeishuStreamOptions {
  host: string;
  region: "feishu" | "lark";
  appId: string;
  appSecret: string;
  fetchImpl: typeof fetch;
  WebSocketImpl: (new (url: string) => MinimalWebSocket) | undefined;
  signal: AbortSignal;
  now: () => number;
  /** A decoded event (`{ header, event }`) from the connection; never awaited. */
  onEvent(payload: Record<string, unknown>): void;
  onOnline(): void;
  setTimer?: (callback: () => void, milliseconds: number) => ReturnType<typeof setTimeout>;
}

/** One stream session: endpoint, socket, frames until it closes. Resolves when the socket ends. */
export async function runFeishuSession(options: FeishuStreamOptions): Promise<void> {
  const endpoint = await requestJson(
    options.fetchImpl,
    `${options.host}/callback/ws/endpoint`,
    {
      method: "POST",
      headers: { "content-type": "application/json", locale: "zh" },
      body: JSON.stringify({ AppID: options.appId, AppSecret: options.appSecret }),
    },
    options.signal,
    "CHANNEL_FEISHU_STREAM_FAILED",
  );
  const code = Number(endpoint.code);
  if (code === 514 || code === 403) throw new PlatformFailure("CHANNEL_FEISHU_AUTH_FAILED", 401);
  const data = record(endpoint.data);
  const rawUrl = text(data.URL, 2_048);
  if (code !== 0 || !rawUrl || !options.WebSocketImpl)
    throw new PlatformFailure("CHANNEL_FEISHU_STREAM_FAILED");
  const url = new URL(rawUrl);
  const root = DOMAIN_ROOT[options.region];
  if (url.protocol !== "wss:" || !(url.hostname === root || url.hostname.endsWith(`.${root}`)))
    throw new PlatformFailure("CHANNEL_FEISHU_STREAM_FAILED");
  const service = Number(url.searchParams.get("service_id"));
  if (!Number.isInteger(service) || service < 0)
    throw new PlatformFailure("CHANNEL_FEISHU_STREAM_FAILED");
  const config = record(data.ClientConfig);
  let pingMs = clampPing(Number(config.PingInterval));
  const timer = options.setTimer ?? setTimeout;
  const fragments = createFragments(options.now);

  // The socket's lifetime: settled once, by `finish`, when it closes, errors or is aborted.
  let settle!: () => void;
  const closed = new Promise<void>((resolve) => {
    settle = resolve;
  });
  {
    const ws = new options.WebSocketImpl!(url.toString());
    (ws as { binaryType?: string }).binaryType = "arraybuffer";
    let done = false;
    let pingTimer: ReturnType<typeof setTimeout> | undefined;
    const finish = () => {
      if (done) return;
      done = true;
      if (pingTimer) clearTimeout(pingTimer);
      options.signal.removeEventListener("abort", finish);
      try {
        ws.close();
      } catch {
        /* already closed */
      }
      settle();
    };
    options.signal.addEventListener("abort", finish, { once: true });
    const send = (frame: FeishuFrame) => {
      if (!done) ws.send(encodeFrame(frame));
    };
    const ping = () => {
      send({
        seqId: 0n,
        logId: 0n,
        service,
        method: METHOD_CONTROL,
        headers: [{ key: "type", value: "ping" }],
        payload: new Uint8Array(),
      });
      pingTimer = timer(ping, pingMs);
    };
    ws.addEventListener("open", () => {
      options.onOnline();
      ping();
    });
    ws.addEventListener("message", (event) => {
      let frame: FeishuFrame;
      try {
        frame = decodeFrame(toBytes(event.data));
      } catch {
        return;
      }
      const type = headerOf(frame, "type");
      if (frame.method === METHOD_CONTROL) {
        if (type === "pong" && frame.payload.length > 0) {
          try {
            const pong = record(JSON.parse(new TextDecoder().decode(frame.payload)));
            pingMs = clampPing(Number(pong.PingInterval), pingMs);
          } catch {
            /* a malformed pong keeps the old interval */
          }
        }
        return;
      }
      if (frame.method !== METHOD_DATA || type !== "event") return;
      // Acknowledge first: the platform redelivers an event that is not answered in a few seconds.
      send({
        ...frame,
        headers: [...frame.headers, { key: "biz_rt", value: "0" }],
        payload: new TextEncoder().encode(JSON.stringify({ code: 200 })),
      });
      const merged = fragments.add(
        headerOf(frame, "message_id") ?? "",
        Number(headerOf(frame, "sum") ?? 1),
        Number(headerOf(frame, "seq") ?? 0),
        frame.payload,
      );
      if (!merged) return;
      try {
        options.onEvent(record(JSON.parse(new TextDecoder().decode(merged))));
      } catch {
        /* an event that is not JSON is dropped */
      }
    });
    ws.addEventListener("error", finish);
    ws.addEventListener("close", finish);
  }
  await closed;
}

const clampPing = (seconds: number, fallback = 120_000) =>
  Number.isFinite(seconds) && seconds >= 10 && seconds <= 600 ? seconds * 1000 : fallback;

function toBytes(value: unknown): Uint8Array {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  throw new Error("CHANNEL_FEISHU_FRAME_INVALID");
}
