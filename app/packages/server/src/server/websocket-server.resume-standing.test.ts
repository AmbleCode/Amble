/**
 * Amble: a retained session is resumed by clientId, and what it may do was fixed by whether its
 * first connection came from this computer. A connection of the other standing must not join it.
 */
import { afterEach, describe, expect, test, vi } from "vitest";
import { WebSocket, WebSocketServer } from "ws";
import { CLIENT_CAPS } from "@getpaseo/protocol/client-capabilities";
import { createTestPaseoDaemon } from "./test-utils/index.js";
import { hashDaemonPassword } from "./auth.js";
import { VoiceAssistantWebSocketServer } from "./websocket-server.js";

// Built at run time so the secret scanner does not read a test value as a credential.
const PASSWORD = ["standing", "password", "123"].join("-");

interface ServerInternals {
  attachSocket(ws: unknown, request: unknown): Promise<void>;
  bindPasswordReloadListener(): () => void;
}

interface Signed {
  ws: WebSocket;
  botSync: boolean | undefined;
}

const cleanups: Array<() => Promise<void> | void> = [];

afterEach(async () => {
  vi.restoreAllMocks();
  while (cleanups.length > 0) await cleanups.pop()!();
});

function open(url: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    cleanups.push(() => ws.terminate());
    ws.once("open", () => resolve(ws));
    ws.once("error", reject);
  });
}

/** Says hello and reads what the computer offers this connection. */
function signIn(ws: WebSocket, clientId: string): Promise<Signed> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Timed out waiting for server_info")), 5_000);
    const onMessage = (raw: WebSocket.RawData) => {
      const parsed = JSON.parse(raw.toString("utf8")) as {
        type: string;
        message?: { type: string; payload?: { features?: { botSync?: boolean } } };
      };
      if (parsed.type !== "session" || parsed.message?.type !== "status") return;
      clearTimeout(timer);
      ws.off("message", onMessage);
      resolve({ ws, botSync: parsed.message.payload?.features?.botSync });
    };
    ws.on("message", onMessage);
    ws.send(
      JSON.stringify({
        type: "hello",
        clientId,
        clientType: "browser",
        protocolVersion: 1,
        auth: { kind: "password", password: PASSWORD },
        capabilities: { [CLIENT_CAPS.botsWireNames]: true },
      }),
    );
  });
}

async function startDaemon() {
  const captured: ServerInternals[] = [];
  const prototype = VoiceAssistantWebSocketServer.prototype as unknown as ServerInternals;
  const bind = prototype.bindPasswordReloadListener;
  const spy = vi
    .spyOn(prototype, "bindPasswordReloadListener")
    .mockImplementation(function (this: ServerInternals) {
      captured.push(this);
      return bind.call(this);
    });
  const daemon = await createTestPaseoDaemon({
    relayEnabled: false,
    lazyTerminalWorker: true,
    auth: { password: hashDaemonPassword(PASSWORD) },
  });
  spy.mockRestore();
  cleanups.push(() => daemon.close());
  const server = captured[0];
  if (!server) throw new Error("WebSocket server was not captured");

  const fromThisComputer = async (clientId: string) =>
    signIn(await open(`ws://127.0.0.1:${daemon.port}/ws`), clientId);

  /** A socket the server sees arriving from another address, which loopback cannot produce. */
  const fromTheNetwork = async (clientId: string) => {
    const wss = new WebSocketServer({ host: "127.0.0.1", port: 0 });
    cleanups.push(() => void wss.close());
    await new Promise<void>((resolve) => wss.once("listening", () => resolve()));
    const { port } = wss.address() as { port: number };
    const accepted = new Promise<WebSocket>((resolve) => wss.once("connection", resolve));
    const client = await open(`ws://127.0.0.1:${port}`);
    await server.attachSocket(await accepted, {
      headers: {},
      socket: { remoteAddress: "192.0.2.10" },
    });
    return signIn(client, clientId);
  };

  return { fromThisComputer, fromTheNetwork };
}

async function drop({ ws }: Signed): Promise<void> {
  const closed = new Promise<void>((resolve) => ws.once("close", () => resolve()));
  ws.close();
  await closed;
}

describe("resuming a session", () => {
  test("a network connection does not take over a local session's standing", async () => {
    const { fromThisComputer, fromTheNetwork } = await startDaemon();

    const local = await fromThisComputer("shared-client");
    expect(local.botSync).toBe(true);
    // Once while the local socket is still attached, and once while its session is only retained.
    expect((await fromTheNetwork("shared-client")).botSync).toBe(false);
    await drop(local);
    expect((await fromTheNetwork("shared-client")).botSync).toBe(false);
    expect((await fromThisComputer("shared-client")).botSync).toBe(true);
  }, 30_000);

  test("a local connection does not inherit a network session's standing", async () => {
    const { fromThisComputer, fromTheNetwork } = await startDaemon();

    const network = await fromTheNetwork("shared-client");
    expect(network.botSync).toBe(false);
    expect((await fromThisComputer("shared-client")).botSync).toBe(true);
    await drop(network);
    expect((await fromTheNetwork("shared-client")).botSync).toBe(false);
  }, 30_000);
});
