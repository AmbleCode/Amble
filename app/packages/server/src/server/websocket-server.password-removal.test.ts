/**
 * Amble: removing the daemon password signs out everyone who signed in with it. Without a
 * password there is no network access, so a session kept open here would be owner access that
 * no new connection could get.
 */
import { afterEach, describe, expect, test, vi } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { WebSocket, WebSocketServer } from "ws";
import { createTestPaseoDaemon, DaemonClient, type TestPaseoDaemon } from "./test-utils/index.js";
import { hashDaemonPassword } from "./auth.js";
import { DaemonPasswordStore } from "./auth/daemon-password-store.js";
import { OWNER_PERMISSIONS } from "./authorization/index.js";
import { readPersistedConfig, savePersistedConfig } from "./persisted-config.js";
import { VoiceAssistantWebSocketServer } from "./websocket-server.js";

// Built at run time so the secret scanner does not read a test value as a credential.
const PASSWORD = ["removal", "password", "123"].join("-");
const NEXT_PASSWORD = ["taken", "over", "456"].join("-");

interface ServerInternals {
  attachExternalSocket: VoiceAssistantWebSocketServer["attachExternalSocket"];
  attachSocket(ws: unknown, request: unknown): Promise<void>;
  bindPasswordReloadListener(): () => void;
}

const cleanups: Array<() => Promise<void> | void> = [];

afterEach(async () => {
  vi.restoreAllMocks();
  while (cleanups.length > 0) await cleanups.pop()!();
});

function waitForClose(ws: WebSocket): Promise<{ code: number; reason: string }> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Timed out waiting for close")), 5_000);
    ws.once("close", (code, reason) => {
      clearTimeout(timer);
      resolve({ code, reason: reason.toString("utf8") });
    });
  });
}

function open(url: string, headers?: Record<string, string>): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers });
    cleanups.push(() => ws.terminate());
    ws.once("open", () => resolve(ws));
    ws.once("error", reject);
  });
}

function hello(ws: WebSocket, clientId: string, password?: string): void {
  ws.send(
    JSON.stringify({
      type: "hello",
      clientId,
      clientType: "browser",
      protocolVersion: 1,
      ...(password ? { auth: { kind: "password", password } } : {}),
    }),
  );
}

function helloAccepted(ws: WebSocket, clientId: string, password?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Timed out waiting for server_info")), 5_000);
    const onMessage = (raw: WebSocket.RawData) => {
      const parsed = JSON.parse(raw.toString("utf8")) as {
        type: string;
        message?: { type: string };
      };
      if (parsed.type !== "session" || parsed.message?.type !== "status") return;
      clearTimeout(timer);
      ws.off("message", onMessage);
      resolve();
    };
    ws.on("message", onMessage);
    hello(ws, clientId, password);
  });
}

/** A client socket plus its server end, for admissions the loopback listener cannot produce. */
async function socketPair(): Promise<{ client: WebSocket; server: WebSocket }> {
  const wss = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  cleanups.push(() => void wss.close());
  await new Promise<void>((resolve) => wss.once("listening", () => resolve()));
  const address = wss.address() as { port: number };
  const accepted = new Promise<WebSocket>((resolve) => wss.once("connection", resolve));
  const client = await open(`ws://127.0.0.1:${address.port}`);
  return { client, server: await accepted };
}

async function startDaemon(passwordStore?: DaemonPasswordStore) {
  const captured: ServerInternals[] = [];
  const prototype = VoiceAssistantWebSocketServer.prototype as unknown as ServerInternals;
  const bind = prototype.bindPasswordReloadListener;
  const spy = vi
    .spyOn(prototype, "bindPasswordReloadListener")
    .mockImplementation(function (this: ServerInternals) {
      captured.push(this);
      return bind.call(this);
    });
  const daemon: TestPaseoDaemon = await createTestPaseoDaemon({
    relayEnabled: false,
    lazyTerminalWorker: true,
    auth: passwordStore
      ? {
          password: passwordStore.getPasswordHash(),
          passwordStore,
          getPasswordHash: () => passwordStore.getPasswordHash(),
          verifyPassword: (candidate) => passwordStore.verify(candidate),
        }
      : { password: hashDaemonPassword(PASSWORD) },
  });
  spy.mockRestore();
  cleanups.push(() => daemon.close());
  const server = captured[0];
  if (!server) throw new Error("WebSocket server was not captured");
  const url = `ws://127.0.0.1:${daemon.port}/ws`;
  const token = (await readFile(path.join(daemon.paseoHome, "local-credential"), "utf8")).trim();
  const local = new DaemonClient({
    url,
    clientId: "local-owner",
    localCredential: () => token,
    reconnect: { enabled: false },
  });
  cleanups.push(() => local.close());
  await local.connect();
  return { daemon, url, local, server };
}

async function connectPasswordClient(url: string, clientId: string): Promise<DaemonClient> {
  const client = new DaemonClient({
    url,
    clientId,
    password: PASSWORD,
    reconnect: { enabled: false },
  });
  cleanups.push(() => client.close());
  await client.connect();
  return client;
}

async function connectPairedDevice(server: ServerInternals): Promise<WebSocket> {
  const pair = await socketPair();
  await server.attachExternalSocket(
    pair.server as unknown as Parameters<ServerInternals["attachExternalSocket"]>[0],
    { transport: "relay" },
    { principalId: "paired-device", permissions: OWNER_PERMISSIONS, authMethod: "paired" },
  );
  await helloAccepted(pair.client, "paired-phone");
  return pair.client;
}

describe("removing the daemon password", () => {
  test("disconnects password clients at once, including ones that have not finished signing in", async () => {
    const { url, local, server } = await startDaemon();

    const helloClient = await open(url);
    await helloAccepted(helloClient, "password-hello", PASSWORD);
    const helloClosed = waitForClose(helloClient);

    const headerClient = await open(url, { Authorization: `Bearer ${PASSWORD}` });
    await helloAccepted(headerClient, "password-header");
    const headerClosed = waitForClose(headerClient);

    // Kept for 90 seconds after its socket drops, waiting to be resumed.
    const retained = await open(url);
    await helloAccepted(retained, "password-retained", PASSWORD);
    retained.close();
    await waitForClose(retained);

    // Opened from the network while the password existed; no hello yet.
    const network = await socketPair();
    await server.attachSocket(network.server, {
      headers: {},
      socket: { remoteAddress: "192.0.2.10" },
    });
    const networkClosed = waitForClose(network.client);

    const result = await local.setDaemonPassword({ password: null });

    expect(result).toMatchObject({ passwordConfigured: false, disconnectedSessionCount: 3 });
    const signedOut = { code: 4401, reason: "Password required" };
    expect(await helloClosed).toEqual(signedOut);
    expect(await headerClosed).toEqual(signedOut);
    expect(await networkClosed).toEqual(signedOut);
    expect(local.isConnected).toBe(true);
  }, 30_000);

  test("keeps paired devices connected", async () => {
    const { url, local, server } = await startDaemon();
    const paired = await connectPairedDevice(server);
    const passwordClient = await open(url);
    await helloAccepted(passwordClient, "password-client", PASSWORD);
    const passwordClosed = waitForClose(passwordClient);

    const result = await local.setDaemonPassword({ password: null });

    expect(result.disconnectedSessionCount).toBe(1);
    await passwordClosed;
    expect(paired.readyState).toBe(WebSocket.OPEN);
    const pong = new Promise<string>((resolve) => {
      paired.on("message", (raw) => {
        const parsed = JSON.parse(raw.toString("utf8")) as { type: string };
        if (parsed.type === "pong") resolve(parsed.type);
      });
    });
    paired.send(JSON.stringify({ type: "ping" }));
    expect(await pong).toBe("pong");
  }, 30_000);

  test("does the same when the password is removed from the config file", async () => {
    const { daemon, url, local, server } = await startDaemon();
    const paired = await connectPairedDevice(server);
    const passwordClient = await open(url);
    await helloAccepted(passwordClient, "password-client", PASSWORD);
    const passwordClosed = waitForClose(passwordClient);

    const persisted = readPersistedConfig(daemon.paseoHome);
    savePersistedConfig(daemon.paseoHome, {
      ...persisted,
      daemon: { ...persisted.daemon, auth: {} },
    });
    const reload = await local.reloadDaemonConfig();

    expect(reload.appliedPaths).toContain("daemon.auth.password");
    expect(await passwordClosed).toEqual({ code: 4401, reason: "Password required" });
    expect(paired.readyState).toBe(WebSocket.OPEN);
    expect(local.isConnected).toBe(true);
  }, 30_000);

  test("answers a password client that removes the password, then disconnects it", async () => {
    const { url } = await startDaemon();
    const client = await connectPasswordClient(url, "password-remover");

    const result = await client.setDaemonPassword({ password: null, currentPassword: PASSWORD });

    expect(result.passwordConfigured).toBe(false);
    await vi.waitFor(() => expect(client.isConnected).toBe(false), { timeout: 5_000 });
  }, 30_000);

  test("refuses a new password from a former password client", async () => {
    let releaseRemoval!: () => void;
    const removalGate = new Promise<void>((resolve) => {
      releaseRemoval = resolve;
    });
    let removalStarted!: () => void;
    const removalStartedPromise = new Promise<void>((resolve) => {
      removalStarted = resolve;
    });
    const store = new DaemonPasswordStore({
      initialHash: hashDaemonPassword(PASSWORD),
      persistHash: async (hash) => {
        if (hash !== null) return;
        removalStarted();
        await removalGate;
      },
    });
    const calls = vi.spyOn(store, "setPassword");
    const { url, local } = await startDaemon(store);
    const former = await connectPasswordClient(url, "former-password-client");

    const removal = local.setDaemonPassword({ password: null });
    await removalStartedPromise;
    // Sent while still signed in, so it queues behind the removal and runs after it.
    const takeover = former
      .setDaemonPassword({ password: NEXT_PASSWORD, currentPassword: PASSWORD })
      .catch(() => undefined);
    await vi.waitFor(() => expect(calls).toHaveBeenCalledTimes(2), { timeout: 5_000 });
    const queued = calls.mock.results[1]!.value as Promise<unknown>;
    releaseRemoval();

    await expect(queued).rejects.toMatchObject({
      code: "incorrect_password",
      message: "The daemon password was removed",
    });
    await removal;
    await takeover;
    expect(store.getPasswordHash()).toBeUndefined();
  }, 30_000);

  test.each(["header", "hello"] as const)(
    "rejects a %s sign-in whose password check was still running",
    async (kind) => {
      let releaseCompare!: () => void;
      const compareGate = new Promise<void>((resolve) => {
        releaseCompare = resolve;
      });
      let compareStarted!: () => void;
      const compareStartedPromise = new Promise<void>((resolve) => {
        compareStarted = resolve;
      });
      const store = new DaemonPasswordStore({
        initialHash: hashDaemonPassword(PASSWORD),
        comparePassword: async () => {
          compareStarted();
          await compareGate;
          return true;
        },
      });
      const { url } = await startDaemon(store);

      let closed: Promise<{ code: number; reason: string }>;
      if (kind === "header") {
        const ws = new WebSocket(url, { headers: { Authorization: `Bearer ${PASSWORD}` } });
        cleanups.push(() => ws.terminate());
        closed = waitForClose(ws);
      } else {
        const ws = await open(url);
        closed = waitForClose(ws);
        hello(ws, "slow-hello", PASSWORD);
      }
      await compareStartedPromise;
      await store.setPassword({ password: null, isLocalCredential: true });
      releaseCompare();

      expect((await closed).code).toBe(4401);
    },
    30_000,
  );
});
