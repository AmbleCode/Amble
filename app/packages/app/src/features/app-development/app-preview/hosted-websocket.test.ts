import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { MessageChannel } from "node:worker_threads";
import { chromium } from "playwright";
import { describe, expect, it, vi } from "vitest";
import { hostedWebSocketAllowedByCsp, serveHostedWebSocket } from "./hosted-websocket";
import type { HostedByteChannel } from "./hosted-http";

const origin = "https://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.preview.lyrestudio.net";
const wsUrl = `wss://${new URL(origin).host}/live?room=1`;
const encode = (value: string) => new TextEncoder().encode(value);

function serverFrame(opcode: number, payload: Uint8Array, fin = true) {
  const head =
    payload.length < 126
      ? new Uint8Array([opcode | (fin ? 0x80 : 0), payload.length])
      : new Uint8Array([opcode | (fin ? 0x80 : 0), 126, payload.length >> 8, payload.length & 255]);
  const frame = new Uint8Array(head.length + payload.length);
  frame.set(head);
  frame.set(payload, head.length);
  return frame.buffer;
}

function clientPayload(bytes: Uint8Array) {
  const length = bytes[1]! & 0x7f;
  const offset = length === 126 ? 4 : length === 127 ? 10 : 2;
  const size =
    length === 126
      ? new DataView(bytes.buffer, bytes.byteOffset).getUint16(2)
      : length === 127
        ? Number(new DataView(bytes.buffer, bytes.byteOffset).getBigUint64(2))
        : length;
  const payload = bytes.slice(offset + 4, offset + 4 + size);
  for (let i = 0; i < payload.length; i++) payload[i] ^= bytes[offset + (i % 4)]!;
  return { opcode: bytes[0]! & 15, payload };
}

function fixture(status = "101 Switching Protocols", extraHeaders = "") {
  let receive: (data: string | ArrayBuffer) => void = () => {};
  let closed: (code: number) => void = () => {};
  const sent: Uint8Array[] = [];
  const channel: HostedByteChannel = {
    async send(data) {
      if (typeof data === "string") return;
      const bytes = new Uint8Array(data);
      sent.push(bytes);
      queueMicrotask(() =>
        receive(JSON.stringify({ type: "lyre.preview.credit", bytes: bytes.length })),
      );
      const text = new TextDecoder().decode(bytes);
      if (!text.startsWith("GET ")) return;
      const key = /Sec-WebSocket-Key: ([^\r\n]+)/.exec(text)?.[1];
      if (!key) return;
      const accept = createHash("sha1")
        .update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")
        .digest("base64");
      queueMicrotask(() =>
        receive(
          encode(
            `HTTP/1.1 ${status}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Accept: ${accept}\r\nSec-WebSocket-Protocol: hmr\r\n${extraHeaders}\r\n`,
          ).buffer,
        ),
      );
    },
    message(listener) {
      receive = listener;
      return () => {
        receive = () => {};
      };
    },
    closed(listener) {
      closed = listener;
      return () => {
        closed = () => {};
      };
    },
    close: vi.fn(),
  };
  return {
    channel,
    sent,
    push: (data: ArrayBuffer) => receive(data),
    disconnect: () => closed(1000),
  };
}

function portPair() {
  const pair = new MessageChannel();
  const messages: Record<string, unknown>[] = [];
  pair.port2.on("message", (value) => messages.push(value));
  pair.port2.start();
  return {
    owner: pair.port1 as unknown as MessagePort,
    app: pair.port2,
    messages,
    wait: async (type: string) => {
      for (let i = 0; i < 100; i++) {
        const found = messages.find((message) => message.type === type);
        if (found) return found;
        await new Promise((resolve) => setTimeout(resolve, 2));
      }
      throw new Error(`Timed out waiting for ${type}`);
    },
  };
}

describe("hosted app WebSocket", () => {
  it("enforces every connect-src policy and default-src fallback", () => {
    const url = new URL(wsUrl);
    expect(
      hostedWebSocketAllowedByCsp(url, origin, ["default-src 'self'; connect-src 'self'"]),
    ).toBe(true);
    expect(
      hostedWebSocketAllowedByCsp(url, origin, ["connect-src 'self'", "connect-src 'none'"]),
    ).toBe(false);
    expect(hostedWebSocketAllowedByCsp(url, origin, ["default-src 'none'"])).toBe(false);
    expect(
      hostedWebSocketAllowedByCsp(url, origin, [
        "script-src 'nonce-a'; connect-src wss://elsewhere.invalid",
      ]),
    ).toBe(false);
    expect(hostedWebSocketAllowedByCsp(url, origin, [`connect-src wss://${url.host}/live`])).toBe(
      true,
    );
    const sibling = new URL(url);
    sibling.pathname = "/liver";
    expect(
      hostedWebSocketAllowedByCsp(sibling, origin, [`connect-src wss://${url.host}/live`]),
    ).toBe(false);
    expect(hostedWebSocketAllowedByCsp(url, origin, [`connect-src wss://${url.host}/live/`])).toBe(
      false,
    );
    expect(hostedWebSocketAllowedByCsp(url, origin, ["connect-src *"])).toBe(true);
  });

  it("rejects a restrictive policy before opening a host stream", async () => {
    const pair = portPair();
    const connect = vi.fn();
    await serveHostedWebSocket(
      { type: "lyre.preview.websocket", url: wsUrl, protocols: [] },
      {
        session: { connect },
        viewerOrigin: origin,
        cspPolicies: ["connect-src 'none'"],
        cookieForRequest: () => "",
        port: pair.owner,
      },
    );
    expect(connect).not.toHaveBeenCalled();
    expect((await pair.wait("close")).code).toBe(1006);
    pair.app.close();
  });

  it("pins the selected origin and rejects an arbitrary host or port", async () => {
    for (const url of [
      "wss://evil.invalid/live",
      `${wsUrl.replace("/live", ":8443/live")}`,
      `${origin.replace("https:", "wss:")}/__lyre/broker`,
    ]) {
      const pair = portPair();
      const connect = vi.fn();
      await serveHostedWebSocket(
        { type: "lyre.preview.websocket", url, protocols: [] },
        {
          session: { connect },
          viewerOrigin: origin,
          cspPolicies: [],
          cookieForRequest: () => "",
          port: pair.owner,
        },
      );
      expect(connect).not.toHaveBeenCalled();
      pair.app.close();
    }
  });

  it("negotiates a subprotocol and carries text, binary, and a clean close with masked client frames", async () => {
    const net = fixture();
    const pair = portPair();
    const serving = serveHostedWebSocket(
      { type: "lyre.preview.websocket", url: wsUrl, protocols: ["hmr"] },
      {
        session: { connect: async () => net.channel },
        viewerOrigin: origin,
        cspPolicies: ["connect-src 'self'"],
        cookieForRequest: () => "sid=private",
        port: pair.owner,
      },
    );
    expect((await pair.wait("open")).protocol).toBe("hmr");
    const handshake = new TextDecoder().decode(net.sent[0]);
    expect(handshake).toContain("GET /live?room=1 HTTP/1.1\r\n");
    expect(handshake).toContain("Host: localhost\r\n");
    expect(handshake).toContain("Cookie: sid=private\r\n");
    expect(handshake).toContain("Sec-WebSocket-Protocol: hmr\r\n");
    expect(handshake).not.toMatch(/authorization|token|credential|lease/i);
    net.push(serverFrame(1, encode("hello "), false));
    net.push(serverFrame(0, encode("world")));
    expect((await pair.wait("message")).data).toBe("hello world");
    net.push(serverFrame(2, new Uint8Array([0, 255, 1])));
    for (let i = 0; i < 100 && pair.messages.filter((x) => x.type === "message").length < 2; i++)
      await new Promise((resolve) => setTimeout(resolve, 2));
    expect(
      new Uint8Array(pair.messages.filter((x) => x.type === "message")[1]!.data as ArrayBuffer),
    ).toEqual(new Uint8Array([0, 255, 1]));
    pair.app.postMessage({ type: "send", data: "client" });
    await pair.wait("sent");
    const sentFrame = clientPayload(net.sent[1]!);
    expect(sentFrame.opcode).toBe(1);
    expect(new TextDecoder().decode(sentFrame.payload)).toBe("client");
    pair.app.postMessage({ type: "send", data: new Uint8Array([2, 3]).buffer });
    for (let i = 0; i < 100 && net.sent.length < 3; i++)
      await new Promise((resolve) => setTimeout(resolve, 2));
    expect(clientPayload(net.sent[2]!).opcode).toBe(2);
    expect(clientPayload(net.sent[2]!).payload).toEqual(new Uint8Array([2, 3]));
    net.push(serverFrame(8, new Uint8Array([3, 232]))); // 1000
    expect((await pair.wait("close")).wasClean).toBe(true);
    await serving;
    pair.app.close();
  });

  it("rejects HTTP redirects and fails an open socket on transport revocation", async () => {
    const redirected = fixture("302 Found");
    const pair = portPair();
    await serveHostedWebSocket(
      { type: "lyre.preview.websocket", url: wsUrl, protocols: ["hmr"] },
      {
        session: { connect: async () => redirected.channel },
        viewerOrigin: origin,
        cspPolicies: [],
        cookieForRequest: () => "",
        port: pair.owner,
      },
    );
    expect((await pair.wait("close")).wasClean).toBe(false);
    pair.app.close();

    const net = fixture();
    const connected = portPair();
    const serving = serveHostedWebSocket(
      { type: "lyre.preview.websocket", url: wsUrl, protocols: ["hmr"] },
      {
        session: { connect: async () => net.channel },
        viewerOrigin: origin,
        cspPolicies: [],
        cookieForRequest: () => "",
        port: connected.owner,
      },
    );
    await connected.wait("open");
    net.disconnect();
    expect((await connected.wait("close")).code).toBe(1006);
    await serving;
    connected.app.close();
  });

  it("stores upgrade cookies only in the trusted jar and closes on cancellation", async () => {
    const net = fixture("101 Switching Protocols", "Set-Cookie: sid=new; HttpOnly; Path=/\r\n");
    const pair = portPair();
    const controller = new AbortController();
    const cookies: [string, string][] = [];
    const serving = serveHostedWebSocket(
      { type: "lyre.preview.websocket", url: wsUrl, protocols: ["hmr"] },
      {
        session: { connect: async () => net.channel },
        viewerOrigin: origin,
        cspPolicies: [],
        cookieForRequest: () => "sid=old",
        setCookieFromHandshake: (value, url) => cookies.push([value, url]),
        port: pair.owner,
        signal: controller.signal,
      },
    );
    await pair.wait("open");
    expect(cookies).toEqual([["sid=new; HttpOnly; Path=/", `${origin}/live?room=1`]]);
    expect(JSON.stringify(pair.messages)).not.toContain("sid=");
    pair.app.postMessage({ type: "close", code: 1000, reason: "done" });
    for (let i = 0; i < 100 && net.sent.length < 2; i++)
      await new Promise((resolve) => setTimeout(resolve, 2));
    expect(clientPayload(net.sent[1]!).opcode).toBe(8);
    controller.abort();
    expect((await pair.wait("close")).code).toBe(1006);
    await serving;
    pair.app.close();
  });
});
