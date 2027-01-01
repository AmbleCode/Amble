import { fromAmbleWire } from "@getpaseo/protocol/amble-wire-names";
import {
  PREVIEW_CREDIT_WINDOW,
  PREVIEW_FRAME_BYTES,
  PreviewCreditSchema,
} from "@getpaseo/protocol/client-preview";
import type { HostedByteChannel } from "./hosted-http";
import { decodeLatin1 } from "./latin1";

const encoder = new TextEncoder();
const utf8 = new TextDecoder("utf-8", { fatal: true });
const MAX_HEADER_BYTES = 16 * 1024;
const MAX_MESSAGE_BYTES = 1024 * 1024;
const MAX_PENDING_BYTES = 2 * MAX_MESSAGE_BYTES;
const MAGIC = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const TOKEN = /^[!#$%&'*+.^_`|~0-9a-zA-Z-]+$/;

export interface HostedWebSocketRequest {
  type: "lyre.preview.websocket";
  url: string;
  protocols: string[];
}

export interface HostedWebSocketOptions {
  session: { connect(): Promise<HostedByteChannel> };
  viewerOrigin: string;
  /** Policies from trusted response headers and meta elements; each is enforced. */
  cspPolicies: readonly string[];
  /** Trusted parent jar only. Never accept cookie text from the broker. */
  cookieForRequest(url: string): string;
  /** Optional trusted jar update from the upgrade response, never forwarded to app code. */
  setCookieFromHandshake?(value: string, url: string): void;
  port: MessagePort;
  signal?: AbortSignal;
}

function append(a: Uint8Array, b: Uint8Array): Uint8Array {
  const result = new Uint8Array(a.length + b.length);
  result.set(a);
  result.set(b, a.length);
  return result;
}

function allowedSource(source: string, target: URL, viewer: URL): boolean {
  if (source === "'none'") return false;
  if (source === "'self'")
    return (
      target.hostname === viewer.hostname &&
      target.port === viewer.port &&
      target.protocol === (viewer.protocol === "https:" ? "wss:" : "ws:")
    );
  if (source === "*") return true;
  if (source === "ws:" || source === "wss:") return target.protocol === source;
  // Conservative host-source subset. Unsupported CSP syntax denies the tunnel.
  const match = /^(?:(ws:|wss:)\/\/)?(\*\.)?([a-z0-9.-]+)(?::(\d{1,5}|\*))?(\/[^\s]*)?$/i.exec(
    source,
  );
  if (!match) return false;
  if (match[1] && match[1] !== target.protocol) return false;
  if (match[2] ? !target.hostname.endsWith(`.${match[3]}`) : target.hostname !== match[3])
    return false;
  if (match[4] && match[4] !== "*" && target.port !== match[4]) return false;
  if (!match[4] && target.port) return false;
  if (
    match[5] &&
    (match[5].endsWith("/") ? !target.pathname.startsWith(match[5]) : target.pathname !== match[5])
  )
    return false;
  return true;
}

/** CSP policies intersect. The fallback is default-src; report-only policies must not be passed. */
export function hostedWebSocketAllowedByCsp(
  url: URL,
  viewerOrigin: string,
  policies: readonly string[],
): boolean {
  const viewer = new URL(viewerOrigin);
  for (const policy of policies) {
    const directives = new Map<string, string[]>();
    for (const part of policy.split(";")) {
      const words = part.trim().split(/\s+/).filter(Boolean);
      const name = words.shift()?.toLowerCase();
      if (name && !directives.has(name)) directives.set(name, words);
    }
    const sources = directives.get("connect-src") ?? directives.get("default-src");
    if (
      sources &&
      (!sources.length || !sources.some((source) => allowedSource(source, url, viewer)))
    )
      return false;
  }
  return true;
}

function parseRequest(raw: unknown, viewerOrigin: string, policies: readonly string[]) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new Error("PREVIEW_ACCESS_DENIED");
  const value = raw as Partial<HostedWebSocketRequest>;
  if (
    value.type !== "lyre.preview.websocket" ||
    typeof value.url !== "string" ||
    !Array.isArray(value.protocols) ||
    value.protocols.length > 16
  )
    throw new Error("PREVIEW_ACCESS_DENIED");
  const viewer = new URL(viewerOrigin);
  if (viewer.protocol !== "https:" && viewer.protocol !== "http:")
    throw new Error("PREVIEW_ACCESS_DENIED");
  const url = new URL(value.url);
  if (
    url.protocol !== (viewer.protocol === "https:" ? "wss:" : "ws:") ||
    url.hostname !== viewer.hostname ||
    url.port !== viewer.port ||
    url.username ||
    url.password ||
    url.hash ||
    url.pathname.startsWith("/__lyre/") ||
    value.url.length > 4096 ||
    !hostedWebSocketAllowedByCsp(url, viewerOrigin, policies)
  )
    throw new Error("PREVIEW_ACCESS_DENIED");
  const protocols = value.protocols.map((protocol) => {
    if (typeof protocol !== "string" || protocol.length > 128 || !TOKEN.test(protocol))
      throw new Error("PREVIEW_ACCESS_DENIED");
    return protocol;
  });
  if (new Set(protocols).size !== protocols.length) throw new Error("PREVIEW_ACCESS_DENIED");
  return { url, protocols };
}

function frame(opcode: number, payload: Uint8Array): Uint8Array {
  if (payload.length > MAX_MESSAGE_BYTES) throw new Error("PREVIEW_BUFFER_LIMIT");
  const extra = payload.length < 126 ? 0 : payload.length <= 65535 ? 2 : 8;
  const head = new Uint8Array(2 + extra + 4);
  head[0] = 0x80 | opcode;
  head[1] = 0x80 | (extra ? (extra === 2 ? 126 : 127) : payload.length);
  if (extra === 2) new DataView(head.buffer).setUint16(2, payload.length);
  if (extra === 8) new DataView(head.buffer).setBigUint64(2, BigInt(payload.length));
  const mask = crypto.getRandomValues(new Uint8Array(4));
  head.set(mask, head.length - 4);
  const result = new Uint8Array(head.length + payload.length);
  result.set(head);
  for (let i = 0; i < payload.length; i++) result[head.length + i] = payload[i]! ^ mask[i % 4]!;
  return result;
}

function closePayload(code: number, reason: string): Uint8Array {
  if (!Number.isInteger(code) || (code !== 1000 && (code < 3000 || code > 4999)))
    throw new Error("PREVIEW_FRAME_DENIED");
  const reasonBytes = encoder.encode(reason);
  if (reasonBytes.length > 123) throw new Error("PREVIEW_FRAME_DENIED");
  const result = new Uint8Array(2 + reasonBytes.length);
  new DataView(result.buffer).setUint16(0, code);
  result.set(reasonBytes, 2);
  return result;
}

function readClose(payload: Uint8Array): { code: number; reason: string } {
  if (payload.length === 0) return { code: 1005, reason: "" };
  if (payload.length === 1) throw new Error("PREVIEW_FRAME_DENIED");
  const code = new DataView(payload.buffer, payload.byteOffset, payload.byteLength).getUint16(0);
  if (code < 1000 || [1004, 1005, 1006, 1015].includes(code) || code >= 5000)
    throw new Error("PREVIEW_FRAME_DENIED");
  return { code, reason: utf8.decode(payload.subarray(2)) };
}

/** One app socket on one host-authorized preview stream. The caller owns the viewer lifetime. */
export async function serveHostedWebSocket(
  raw: unknown,
  options: HostedWebSocketOptions,
): Promise<void> {
  const { port, signal } = options;
  let channel: HostedByteChannel | undefined;
  let finished = false;
  let opened = false;
  let closeSent = false;
  let outgoing = 0;
  let pendingBytes = 0;
  let wakeCredit: (() => void) | undefined;
  let input: Uint8Array<ArrayBufferLike> = new Uint8Array();
  let fragmentOpcode = 0;
  let fragments: Uint8Array<ArrayBufferLike> = new Uint8Array();
  let phase: "handshake" | "frames" = "handshake";
  let expectedAccept = "";
  let offered: string[] = [];
  let cookieUrl = "";
  let settle: () => void = () => {};
  const done = new Promise<void>((resolve) => {
    settle = resolve;
  });
  const finish = (code = 1006, reason = "", clean = false) => {
    if (finished) return;
    finished = true;
    wakeCredit?.();
    if (!opened || !clean) port.postMessage({ type: "error" });
    port.postMessage({ type: "close", code, reason, wasClean: clean });
    port.close();
    channel?.close();
    settle();
  };
  const abort = () => finish();
  signal?.addEventListener("abort", abort, { once: true });
  let timeout = setTimeout(() => finish(), 15_000);
  const sendBytes = async (bytes: Uint8Array) => {
    if (!channel) throw new Error("PREVIEW_DISCONNECTED");
    for (let offset = 0; offset < bytes.length; offset += PREVIEW_FRAME_BYTES) {
      if (finished) return;
      const part = bytes.slice(offset, offset + PREVIEW_FRAME_BYTES);
      while (outgoing + part.length > PREVIEW_CREDIT_WINDOW) {
        if (finished) return;
        await new Promise<void>((resolve) => {
          wakeCredit = resolve;
        });
      }
      wakeCredit = undefined;
      if (finished) return;
      outgoing += part.length;
      await channel.send(part.buffer);
    }
  };
  let writes = Promise.resolve();
  const queueWrite = (bytes: Uint8Array, ack = 0) => {
    pendingBytes += bytes.length;
    if (pendingBytes > MAX_PENDING_BYTES) {
      finish();
      return;
    }
    writes = writes
      .then(async () => {
        if (finished) return undefined;
        await sendBytes(bytes);
        pendingBytes -= bytes.length;
        if (ack && !finished) port.postMessage({ type: "sent", bytes: ack });
        return undefined;
      })
      .catch(() => finish());
  };
  const consumeFrames = () => {
    while (input.length >= 2) {
      if (finished) break;
      const first = input[0]!;
      const second = input[1]!;
      if (first & 0x70 || second & 0x80) throw new Error("PREVIEW_FRAME_DENIED");
      let length = second & 0x7f;
      let offset = 2;
      if (length === 126) {
        if (input.length < 4) return;
        length = new DataView(input.buffer, input.byteOffset).getUint16(2);
        offset = 4;
      } else if (length === 127) {
        if (input.length < 10) return;
        const wide = new DataView(input.buffer, input.byteOffset).getBigUint64(2);
        if (wide > BigInt(MAX_MESSAGE_BYTES)) throw new Error("PREVIEW_BUFFER_LIMIT");
        length = Number(wide);
        offset = 10;
      }
      if (length > MAX_MESSAGE_BYTES || fragments.length + length > MAX_MESSAGE_BYTES)
        throw new Error("PREVIEW_BUFFER_LIMIT");
      if (input.length < offset + length) return;
      const opcode = first & 0x0f;
      const fin = !!(first & 0x80);
      const payload = input.slice(offset, offset + length);
      input = input.slice(offset + length);
      if (opcode >= 8) {
        if (!fin || length > 125) throw new Error("PREVIEW_FRAME_DENIED");
        if (opcode === 8) {
          const closing = readClose(payload);
          if (!closeSent) {
            closeSent = true;
            queueWrite(frame(8, payload));
          }
          void writes.then(() => finish(closing.code, closing.reason, true));
          return;
        }
        if (opcode === 9) queueWrite(frame(10, payload));
        else if (opcode !== 10) throw new Error("PREVIEW_FRAME_DENIED");
        continue;
      }
      if (opcode === 0) {
        if (!fragmentOpcode) throw new Error("PREVIEW_FRAME_DENIED");
      } else if (opcode === 1 || opcode === 2) {
        if (fragmentOpcode) throw new Error("PREVIEW_FRAME_DENIED");
        fragmentOpcode = opcode;
      } else throw new Error("PREVIEW_FRAME_DENIED");
      fragments = append(fragments, payload);
      if (!fin) continue;
      if (fragmentOpcode === 1) port.postMessage({ type: "message", data: utf8.decode(fragments) });
      else {
        const binary = fragments.buffer.slice(0);
        port.postMessage({ type: "message", data: binary }, [binary]);
      }
      fragments = new Uint8Array();
      fragmentOpcode = 0;
    }
  };
  const consume = (bytes: Uint8Array) => {
    input = append(input, bytes);
    if (phase === "handshake") {
      const marker = encoder.encode("\r\n\r\n");
      let end = -1;
      for (let i = 0; i <= input.length - marker.length; i++) {
        if (marker.every((byte, j) => input[i + j] === byte)) {
          end = i;
          break;
        }
      }
      if (end < 0) {
        if (input.length > MAX_HEADER_BYTES) throw new Error("PREVIEW_BUFFER_LIMIT");
        return;
      }
      if (end > MAX_HEADER_BYTES) throw new Error("PREVIEW_BUFFER_LIMIT");
      const lines = decodeLatin1(input.slice(0, end)).split("\r\n");
      input = input.slice(end + 4);
      if (!/^HTTP\/1\.[01] 101(?:\s|$)/.test(lines.shift() ?? ""))
        throw new Error("PREVIEW_FRAME_DENIED"); // Includes all redirects: never follow.
      const headers = new Map<string, string[]>();
      for (const line of lines) {
        const colon = line.indexOf(":");
        const name = line.slice(0, colon).toLowerCase();
        if (colon <= 0 || !TOKEN.test(name)) throw new Error("PREVIEW_FRAME_DENIED");
        const values = headers.get(name) ?? [];
        values.push(line.slice(colon + 1).trim());
        headers.set(name, values);
      }
      const one = (name: string) => {
        const values = headers.get(name) ?? [];
        if (values.length !== 1) throw new Error("PREVIEW_FRAME_DENIED");
        return values[0]!;
      };
      if (
        !one("connection")
          .toLowerCase()
          .split(/\s*,\s*/)
          .includes("upgrade") ||
        one("upgrade").toLowerCase() !== "websocket" ||
        one("sec-websocket-accept") !== expectedAccept ||
        headers.has("sec-websocket-extensions")
      )
        throw new Error("PREVIEW_FRAME_DENIED");
      const protocol = headers.has("sec-websocket-protocol") ? one("sec-websocket-protocol") : "";
      if (protocol && !offered.includes(protocol)) throw new Error("PREVIEW_FRAME_DENIED");
      for (const cookie of headers.get("set-cookie") ?? [])
        options.setCookieFromHandshake?.(cookie, cookieUrl);
      phase = "frames";
      opened = true;
      clearTimeout(timeout);
      port.postMessage({ type: "open", protocol });
    }
    consumeFrames();
  };
  try {
    if (signal?.aborted) {
      finish();
      return;
    }
    const { url, protocols } = parseRequest(raw, options.viewerOrigin, options.cspPolicies);
    offered = protocols;
    cookieUrl = url.href.replace(/^ws/, "http");
    channel = await options.session.connect();
    if (finished) return;
    const key = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
    const digest = await crypto.subtle.digest("SHA-1", encoder.encode(`${key}${MAGIC}`));
    expectedAccept = btoa(String.fromCharCode(...new Uint8Array(digest)));
    const cookie = options.cookieForRequest(cookieUrl);
    if (
      cookie.length > 8192 ||
      cookie.includes("\r") ||
      cookie.includes("\n") ||
      cookie.includes("\0")
    )
      throw new Error("PREVIEW_ACCESS_DENIED");
    const request = [
      `GET ${url.pathname}${url.search} HTTP/1.1`,
      "Host: localhost",
      "Upgrade: websocket",
      "Connection: Upgrade",
      `Sec-WebSocket-Key: ${key}`,
      "Sec-WebSocket-Version: 13",
      `Origin: ${options.viewerOrigin}`,
      ...(protocols.length ? [`Sec-WebSocket-Protocol: ${protocols.join(", ")}`] : []),
      ...(cookie ? [`Cookie: ${cookie}`] : []),
      "",
      "",
    ].join("\r\n");
    if (request.length > MAX_HEADER_BYTES) throw new Error("PREVIEW_BUFFER_LIMIT");
    let received = Promise.resolve();
    const offMessage = channel.message((data) => {
      if (finished) return;
      if (typeof data === "string") {
        try {
          const credit = PreviewCreditSchema.parse(fromAmbleWire(JSON.parse(data)));
          if (credit.bytes > outgoing) throw new Error("PREVIEW_CREDIT_DENIED");
          outgoing -= credit.bytes;
          wakeCredit?.();
        } catch {
          finish();
        }
        return;
      }
      if (
        !(data instanceof ArrayBuffer) ||
        data.byteLength === 0 ||
        data.byteLength > PREVIEW_FRAME_BYTES
      ) {
        finish();
        return;
      }
      received = received
        .then(async () => {
          consume(new Uint8Array(data));
          if (!finished)
            await channel!.send(
              JSON.stringify({ type: "lyre.preview.credit", bytes: data.byteLength }),
            );
          return undefined;
        })
        .catch(() => finish());
    });
    const offClose = channel.closed(() => finish());
    port.addEventListener("message", ({ data }) => {
      if (finished || !data || typeof data !== "object") return;
      if (data.type === "abort") {
        finish();
        return;
      }
      if (data.type === "close") {
        if (!opened || closeSent) return;
        try {
          const code = data.code === undefined ? 1000 : data.code;
          const reason = data.reason === undefined ? "" : data.reason;
          if (typeof reason !== "string") throw new Error("PREVIEW_FRAME_DENIED");
          closeSent = true;
          queueWrite(frame(8, closePayload(code, reason)));
          clearTimeout(timeout);
          timeout = setTimeout(() => finish(), 5_000);
        } catch {
          finish();
        }
        return;
      }
      if (data.type !== "send" || !opened || closeSent) {
        finish();
        return;
      }
      const payload =
        typeof data.data === "string"
          ? encoder.encode(data.data)
          : data.data instanceof ArrayBuffer
            ? new Uint8Array(data.data)
            : null;
      if (!payload || payload.length > MAX_MESSAGE_BYTES) {
        finish();
        return;
      }
      queueWrite(frame(typeof data.data === "string" ? 1 : 2, payload), payload.length);
    });
    port.start();
    queueWrite(encoder.encode(request));
    await done;
    offMessage();
    offClose();
  } catch {
    finish();
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
    channel?.close();
    port.close();
  }
}
