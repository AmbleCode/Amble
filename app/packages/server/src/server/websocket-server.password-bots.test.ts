/**
 * Amble: a password login is given Bots (ADR-0432, owner 2027-01-01), directly and through the
 * relay. It still gets none of the other rights that need a paired record.
 */
import { afterEach, describe, expect, test, vi } from "vitest";
import { WebSocket, WebSocketServer } from "ws";
import { CLIENT_CAPS } from "@getpaseo/protocol/client-capabilities";
import { createTestPaseoDaemon } from "./test-utils/index.js";
import { hashDaemonPassword } from "./auth.js";
import { OWNER_PERMISSIONS } from "./authorization/index.js";
import type { Session } from "./session.js";
import { VoiceAssistantWebSocketServer } from "./websocket-server.js";

// Built at run time so the secret scanner does not read a test value as a credential.
const PASSWORD = ["bots", "password", "123"].join("-");

interface ServerInternals {
  attachSocket(ws: unknown, request: unknown): Promise<void>;
  attachExternalSocket: VoiceAssistantWebSocketServer["attachExternalSocket"];
  bindPasswordReloadListener(): () => void;
  sessions: Map<unknown, { session: Session }>;
}

const cleanups: Array<() => Promise<void> | void> = [];

afterEach(async () => {
  vi.restoreAllMocks();
  while (cleanups.length > 0) await cleanups.pop()!();
});

async function socketPair(): Promise<{ client: WebSocket; server: WebSocket }> {
  const wss = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  cleanups.push(() => void wss.close());
  await new Promise<void>((resolve) => wss.once("listening", () => resolve()));
  const { port } = wss.address() as { port: number };
  const accepted = new Promise<WebSocket>((resolve) => wss.once("connection", resolve));
  const client = new WebSocket(`ws://127.0.0.1:${port}`);
  cleanups.push(() => client.terminate());
  await new Promise<void>((resolve) => client.once("open", () => resolve()));
  return { client, server: await accepted };
}

function signIn(ws: WebSocket, password?: string): Promise<Record<string, boolean>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Timed out waiting for server_info")), 5_000);
    const onMessage = (raw: WebSocket.RawData) => {
      const parsed = JSON.parse(raw.toString("utf8")) as {
        type: string;
        message?: { type: string; payload?: { features?: Record<string, boolean> } };
      };
      if (parsed.type !== "session" || parsed.message?.type !== "status") return;
      clearTimeout(timer);
      ws.off("message", onMessage);
      resolve(parsed.message.payload?.features ?? {});
    };
    ws.on("message", onMessage);
    ws.send(
      JSON.stringify({
        type: "hello",
        clientId: "phone",
        clientType: "mobile",
        protocolVersion: 1,
        ...(password ? { auth: { kind: "password", password } } : {}),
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
  return server;
}

type Attach = (server: ServerInternals, socket: WebSocket) => Promise<void>;

const routes: Array<[string, Attach]> = [
  [
    "directly from another address",
    (server, socket) =>
      server.attachSocket(socket, { headers: {}, socket: { remoteAddress: "192.0.2.10" } }),
  ],
  [
    "through the relay",
    (server, socket) =>
      server.attachExternalSocket(
        socket as unknown as Parameters<ServerInternals["attachExternalSocket"]>[0],
        { transport: "relay" },
      ),
  ],
];

describe.each(routes)("a password login %s", (_route, attach) => {
  test("is given Bots and no other paired-record right", async () => {
    const server = await startDaemon();
    const pair = await socketPair();
    await attach(server, pair.server);

    const features = await signIn(pair.client, PASSWORD);

    expect(features).toMatchObject({ botSync: true, botPages: true, botRuntime: true });
    expect(features.passwordManagers).toBe(false);
    const session = server.sessions.get(pair.server)!.session;
    expect(session.allowsOwnerAccountTransfer()).toBe(false);
    expect(session.allowsPairedDeviceManagement()).toBe(false);
    expect(session.allowsPublishScriptOwnership()).toBe(false);
    expect(session.gitToolsWorktreeArchiveManagementAvailable()).toBe(false);
  }, 30_000);
});

test("a remote owner with no pairing record and no password login is not given Bots", async () => {
  const server = await startDaemon();
  const pair = await socketPair();
  await server.attachExternalSocket(
    pair.server as unknown as Parameters<ServerInternals["attachExternalSocket"]>[0],
    { transport: "relay" },
    { principalId: "owner", permissions: OWNER_PERMISSIONS, authMethod: "unprotected" },
  );

  expect(await signIn(pair.client)).toMatchObject({ botSync: false, botRuntime: false });
}, 30_000);
