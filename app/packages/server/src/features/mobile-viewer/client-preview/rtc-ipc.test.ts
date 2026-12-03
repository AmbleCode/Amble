import { createServer } from "node:http";
import { connect } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { WebSocket } from "ws";
import { expect, test, vi } from "vitest";
import { mountRtcPreview, RTC_PREVIEW_PATH } from "./rtc-ipc.js";
import { PreviewRtcSessions } from "./rtc-sessions.js";
import type { PrivatePreviewHost } from "./host.js";

test("RTC data sockets require OS IPC, engine identity, and an exact live binding", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "preview-rtc-ipc-"));
  const socketPath =
    process.platform === "win32"
      ? `\\\\.\\pipe\\amble-preview-rtc-${randomUUID()}`
      : path.join(directory, "test.sock");
  const identity = { serverId: "host", daemonPublicKeyB64: "host-key" };
  const sessions = new PreviewRtcSessions(identity);
  const commands: Array<{ sessionId: string; bindingSecret: string }> = [];
  sessions.registerEngine({
    send: (message) => {
      if (message.type === "preview.rtc.engine.open.request") commands.push(message);
    },
  });
  const opened = sessions.open({
    principalId: "owner",
    ownerSource: {},
    target: { workspaceId: "workspace", scriptName: "web" },
    authorized: async () => true,
    deliver: vi.fn(),
    ended: vi.fn(),
  });
  await vi.waitFor(() => expect(commands).toHaveLength(1));
  const command = commands[0]!;
  sessions.engineOpened(command.sessionId, true);
  await opened;
  const attachRtcBound = vi.fn();
  const host = { attachRtcBound } as unknown as PrivatePreviewHost;
  const server = createServer();
  const tcp = createServer();
  const stop = mountRtcPreview(server, host, sessions, identity);
  const stopTcp = mountRtcPreview(tcp, host, sessions, identity);
  await new Promise<void>((resolve) => server.listen(socketPath, resolve));
  await new Promise<void>((resolve) => tcp.listen(0, "127.0.0.1", resolve));
  const peers: WebSocket[] = [];
  const headers = {
    "x-amble-server-id": identity.serverId,
    "x-amble-host-key": identity.daemonPublicKeyB64,
    "x-amble-rtc-session": command.sessionId,
    "x-amble-rtc-secret": command.bindingSecret,
  };
  const open = (options: { tcp?: boolean; headers?: Record<string, string> } = {}) => {
    const address = tcp.address();
    if (!address || typeof address === "string") throw new Error("fixture");
    const ws = new WebSocket(`ws://127.0.0.1:${address.port}${RTC_PREVIEW_PATH}`, {
      ...(options.tcp ? {} : { createConnection: () => connect({ path: socketPath }) }),
      headers: options.headers ?? headers,
    });
    peers.push(ws);
    return new Promise<WebSocket>((resolve, reject) => {
      ws.once("open", () => resolve(ws));
      ws.once("error", reject);
    });
  };
  try {
    await expect(open({ tcp: true })).rejects.toThrow();
    await expect(
      open({ headers: { ...headers, Origin: "https://app.lyrestudio.net" } }),
    ).rejects.toThrow();
    await expect(open({ headers: { ...headers, "x-amble-host-key": "other" } })).rejects.toThrow();
    await expect(
      open({ headers: { ...headers, "x-amble-rtc-secret": "wrong" } }),
    ).rejects.toThrow();
    // Previous release (v0.1.11) desktop: only the x-lyre-* spellings are sent.
    const legacy = await open({
      headers: {
        "x-lyre-server-id": identity.serverId,
        "x-lyre-host-key": identity.daemonPublicKeyB64,
        "x-lyre-rtc-session": command.sessionId,
        "x-lyre-rtc-secret": command.bindingSecret,
      },
    });
    legacy.close();
    attachRtcBound.mockClear();
    const peer = await open();
    expect(attachRtcBound).toHaveBeenCalledOnce();
    expect(attachRtcBound.mock.calls[0]?.[1]).toMatchObject({
      principalId: "owner",
      target: { workspaceId: "workspace", scriptName: "web" },
    });
    const closed = new Promise<void>((resolve) => peer.once("close", () => resolve()));
    sessions.closeForPrincipal("owner");
    await closed;
    await expect(open()).rejects.toThrow();
  } finally {
    for (const peer of peers) peer.terminate();
    stop();
    stopTcp();
    sessions.closeAll();
    await Promise.all(
      [server, tcp].map(
        (listener) => new Promise<void>((resolve) => listener.close(() => resolve())),
      ),
    );
    await rm(directory, { recursive: true, force: true });
  }
});
