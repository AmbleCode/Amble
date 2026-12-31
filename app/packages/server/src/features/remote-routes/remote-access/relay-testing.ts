// A stand-in relay and an encrypted channel to a test host, for the tests that connect the way
// a paired device does.
import { createServer as createHttpServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { WebSocket, WebSocketServer, type RawData } from "ws";
import type { DaemonTransport } from "@getpaseo/client/internal/daemon-client-transport-types";
import { buildRelayWebSocketUrl } from "@getpaseo/protocol/daemon-endpoints";
import { openClientSecureChannel, type SecureChannel } from "@getpaseo/relay/e2ee";

type Cleanups = Array<() => Promise<void> | void>;

/** Untrusted relay stand-in: pairs a client socket with the daemon's data socket. */
export async function startRelay(cleanups: Cleanups) {
  const server: HttpServer = createHttpServer();
  const wss = new WebSocketServer({ server, path: "/ws" });
  let control: WebSocket | null = null;
  let controlReady!: () => void;
  const ready = new Promise<void>((resolve) => (controlReady = resolve));
  const clients = new Map<string, { ws: WebSocket; queue: Array<[RawData, boolean]> }>();
  let seq = 0;
  wss.on("connection", (ws, req) => {
    const url = new URL(req.url ?? "/ws", "http://127.0.0.1");
    const role = url.searchParams.get("role");
    const connectionId = url.searchParams.get("connectionId");
    if (role === "server" && !connectionId) {
      control = ws;
      ws.send(JSON.stringify({ type: "sync", connectionIds: [] }));
      controlReady();
      return;
    }
    if (role === "client") {
      const id = `conn-${++seq}`;
      const entry = { ws, queue: [] as Array<[RawData, boolean]> };
      clients.set(id, entry);
      ws.on("message", (data, isBinary) => entry.queue.push([data, isBinary]));
      control?.send(JSON.stringify({ type: "connected", connectionId: id }));
      return;
    }
    const client = connectionId ? clients.get(connectionId) : undefined;
    if (!client) {
      ws.close(1008, "Unknown connectionId");
      return;
    }
    for (const [data, isBinary] of client.queue) ws.send(data, { binary: isBinary });
    client.ws.removeAllListeners("message");
    client.ws.on("message", (data, isBinary) => ws.send(data, { binary: isBinary }));
    ws.on("message", (data, isBinary) => client.ws.send(data, { binary: isBinary }));
    client.ws.on("close", () => ws.close());
    ws.on("close", (code, reason) => {
      if (client.ws.readyState !== WebSocket.OPEN) return;
      // 1005 and 1006 report how a socket ended; they cannot be sent.
      if (code === 1005 || code === 1006) client.ws.close();
      else client.ws.close(code, reason.toString());
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  cleanups.push(
    () =>
      new Promise<void>((resolve) => {
        for (const ws of wss.clients) ws.terminate();
        wss.close();
        server.close(() => resolve());
      }),
  );
  return { port: (server.address() as AddressInfo).port, ready };
}

/** Opens the encrypted relay channel to the daemon and records every reply in order. */
export async function openRelayChannel(
  cleanups: Cleanups,
  input: { relayPort: number; serverId: string; daemonPublicKeyB64: string },
) {
  const raw = new WebSocket(
    buildRelayWebSocketUrl({
      endpoint: `127.0.0.1:${input.relayPort}`,
      useTls: false,
      serverId: input.serverId,
      role: "client",
    }),
  );
  cleanups.push(() => raw.terminate());
  await new Promise<void>((resolve, reject) => {
    raw.once("open", resolve);
    raw.once("error", reject);
  });
  const texts: string[] = [];
  const binaries: Uint8Array[] = [];
  let closed: { code: number; reason: string } | null = null;
  const waiters: Array<() => void> = [];
  const onData = new Set<(data: unknown, isBinary: boolean) => void>();
  const onClosed = new Set<() => void>();
  const wake = () => {
    for (const waiter of waiters.splice(0)) waiter();
  };
  const wire = {
    send: (data: string | ArrayBuffer) =>
      new Promise<void>((resolve, reject) => {
        raw.send(data, (err) => {
          if (err) reject(err);
          else resolve();
        });
      }),
    close: (code?: number, reason?: string) => raw.close(code, reason),
    onmessage: null as null | ((event: { data: string | ArrayBuffer; isBinary: boolean }) => void),
    onclose: null as null | ((code: number, reason: string) => void),
    onerror: null as null | ((error: Error) => void),
  };
  raw.on("message", (data, isBinary) => {
    const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
    if (!isBinary) wire.onmessage?.({ data: buffer.toString("utf8"), isBinary: false });
    else wire.onmessage?.({ data: new Uint8Array(buffer).buffer, isBinary: true });
  });
  raw.on("close", (code, reason) => wire.onclose?.(code, reason.toString()));
  const channel: SecureChannel = await openClientSecureChannel(wire, {
    daemonPublicKeyB64: input.daemonPublicKeyB64,
    events: {
      onmessage: (data) => {
        if (typeof data === "string") texts.push(data);
        else binaries.push(new Uint8Array(data));
        for (const handler of onData) handler(data, typeof data !== "string");
        wake();
      },
      onclose: (code, reason) => {
        closed = { code, reason };
        for (const handler of onClosed) handler();
        wake();
      },
    },
  });
  cleanups.push(() => channel.close());
  const nextText = async (index: number) => {
    const deadline = Date.now() + 10_000;
    const isClosed = () => closed !== null;
    while (texts.length <= index && !isClosed() && Date.now() < deadline)
      await new Promise<void>((resolve) => {
        waiters.push(resolve);
        setTimeout(resolve, 200).unref();
      });
    return texts[index] === undefined ? null : JSON.parse(texts[index]!);
  };
  /** Hand the open channel to the real client, after admission has been answered. */
  const transport = (): DaemonTransport => ({
    send: (data) => channel.send(data as string | ArrayBuffer),
    close: () => channel.close(),
    onMessage: (handler) => {
      onData.add(handler);
      return () => onData.delete(handler);
    },
    onOpen: (handler) => {
      queueMicrotask(handler);
      return () => {};
    },
    onClose: (handler) => {
      onClosed.add(handler);
      return () => onClosed.delete(handler);
    },
    onError: () => () => {},
  });
  const sessionTypes = () =>
    texts.flatMap((text) => {
      const frame = JSON.parse(text) as { type?: string; message?: { type: string } };
      return frame.type === "session" && frame.message ? [frame.message.type] : [];
    });
  /** The parsed frame at this position, or undefined when it has not arrived. */
  const textAt = (index: number) =>
    texts[index] === undefined ? undefined : JSON.parse(texts[index]!);
  return { channel, nextText, textAt, binaries, closed: () => closed, transport, sessionTypes };
}
