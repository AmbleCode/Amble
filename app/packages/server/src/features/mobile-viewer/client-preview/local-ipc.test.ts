import { createServer } from "node:http";
import { connect } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { WebSocket } from "ws";
import { expect, test, vi } from "vitest";
import { mountLocalPreview, LOCAL_PREVIEW_PATH } from "./local-ipc.js";
import type { PrivatePreviewHost } from "./host.js";
import type { PreviewSocket } from "./channel.js";
import { VoiceAssistantWebSocketServer } from "../../../server/websocket-server.js";

test("local preview endpoint accepts actual IPC, rejects TCP, Origin and mismatched host identity", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "preview-ipc-"));
  const socketPath =
    process.platform === "win32"
      ? `\\\\.\\pipe\\amble-preview-${randomUUID()}`
      : path.join(directory, "test.sock");
  const identity = { serverId: "host", daemonPublicKeyB64: "host-key" };
  const attachLocal = vi.fn((socket: PreviewSocket) =>
    socket.on("message", (data) => {
      void socket.send(String(data));
    }),
  );
  const host = { attachLocal } as unknown as PrivatePreviewHost;
  const server = createServer();
  const tcp = createServer();
  const stop = mountLocalPreview(server, host, identity);
  const stopTcp = mountLocalPreview(tcp, host, identity);
  const voice = Object.create(VoiceAssistantWebSocketServer.prototype);
  voice.verifyWsUpgrade = (
    _req: unknown,
    _origins: unknown,
    _hosts: unknown,
    callback: (ok: boolean) => void,
  ) => callback(true);
  voice.attachAuthenticatedSocket = (socket: WebSocket) => socket.send("agent-ready");
  const agentSockets = voice.createWebSocketServer(server, {
    excludedUpgradePath: LOCAL_PREVIEW_PATH,
  });
  await new Promise<void>((resolve) => server.listen(socketPath, resolve));
  await new Promise<void>((resolve) => tcp.listen(0, "127.0.0.1", resolve));
  const peers: WebSocket[] = [];
  const headers = {
    "x-amble-server-id": identity.serverId,
    "x-amble-host-key": identity.daemonPublicKeyB64,
  };
  const open = (options: { tcp?: boolean; headers?: Record<string, string> } = {}) => {
    const address = tcp.address();
    if (!address || typeof address === "string") throw new Error("fixture");
    const ws = new WebSocket(`ws://127.0.0.1:${address.port}${LOCAL_PREVIEW_PATH}`, {
      ...(options.tcp ? {} : { createConnection: () => connect({ path: socketPath }) }),
      headers: options.headers ?? headers,
    });
    peers.push(ws);
    return new Promise<WebSocket>((resolve, reject) => {
      ws.once("open", () => resolve(ws));
      ws.on("error", reject);
    });
  };
  try {
    const agent = new WebSocket("ws://localhost/ws", {
      createConnection: () => connect({ path: socketPath }),
    });
    peers.push(agent);
    const ready = await new Promise<string>((resolve, reject) => {
      agent.once("message", (data) => resolve(data.toString()));
      agent.on("error", reject);
    });
    expect(ready).toBe("agent-ready");
    const ws = await open();
    const response = new Promise<string>((resolve) =>
      ws.once("message", (value) => resolve(value.toString())),
    );
    ws.send("authenticated-fixture-frame");
    expect(await response).toBe("authenticated-fixture-frame");
    await expect(open({ tcp: true })).rejects.toThrow();
    await expect(open({ headers: { ...headers, Origin: "http://localhost" } })).rejects.toThrow();
    await expect(open({ headers: { ...headers, "x-amble-host-key": "other" } })).rejects.toThrow();
    expect(attachLocal).toHaveBeenCalledOnce();
  } finally {
    for (const peer of peers) peer.terminate();
    for (const peer of agentSockets.clients) peer.terminate();
    agentSockets.close();
    stop();
    stopTcp();
    await Promise.all(
      [server, tcp].map(
        (listener) => new Promise<void>((resolve) => listener.close(() => resolve())),
      ),
    );
    await rm(directory, { recursive: true, force: true });
  }
});
