import { createServer } from "node:http";
import { WebSocketServer } from "ws";
import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { createStudioLocalOwnerSessionFactory, openStudioLocalChannel } from "./index";
import { STUDIO_LOCAL_AUTHORITY_PATH } from "@getpaseo/protocol/studio-local-preview";
import type { HostedPreviewSession } from "../../../../app/src/features/app-development/app-preview/contracts/index";

const identity = {
  serverId: "fixture",
  daemonPublicKeyB64: Buffer.alloc(32, 1).toString("base64"),
};
it("construction reads no proof; non-local or wrong host selection cannot enter owner authority", async () => {
  const readProof = vi.fn();
  const createHostedTransport = vi.fn();
  const factory = createStudioLocalOwnerSessionFactory({
    selected: { kind: "local", home: "fixture", listen: "pipe://fixture", socketPath: "fixture" },
    identity,
    isCurrent: () => true,
    readProof,
    createHostedTransport,
  });
  expect(readProof).not.toHaveBeenCalled();
  await expect(
    factory({
      serverId: "other",
      target: { workspaceId: "a", scriptName: "b" },
      signal: new AbortController().signal,
    }),
  ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(readProof).not.toHaveBeenCalled();
  expect(createHostedTransport).not.toHaveBeenCalled();
});
it("password mode and invalid home cannot trigger a local proof read", async () => {
  const readProof = vi.fn();
  const createHostedTransport = vi.fn();
  const local = {
    kind: "local" as const,
    home: "fixture",
    listen: "pipe://fixture",
    socketPath: "fixture",
  };
  for (const selected of [
    { ...local, home: "" },
    { ...local, kind: "password" },
  ]) {
    const factory = createStudioLocalOwnerSessionFactory({
      selected: selected as typeof local,
      identity,
      isCurrent: () => true,
      readProof,
      createHostedTransport,
    });
    await expect(
      factory({
        serverId: identity.serverId,
        target: { workspaceId: "a", scriptName: "b" },
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  }
  expect(readProof).not.toHaveBeenCalled();
  expect(createHostedTransport).not.toHaveBeenCalled();
});
it("old hosts/missing route are unavailable and never fall back to TCP or password", async () => {
  const server = createServer();
  server.on("upgrade", (_req, socket) =>
    socket.end("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"),
  );
  const socketPath =
    process.platform === "win32"
      ? `\\\\.\\pipe\\studio-old-${randomUUID()}`
      : `/tmp/studio-old-${randomUUID()}.sock`;
  await new Promise<void>((done) => server.listen(socketPath, done));
  const createHostedTransport = vi.fn();
  const factory = createStudioLocalOwnerSessionFactory({
    selected: { kind: "local", home: "fixture", listen: `pipe://${socketPath}`, socketPath },
    identity,
    isCurrent: () => true,
    readProof: async () => "fixture-proof",
    createHostedTransport,
  });
  try {
    await expect(
      factory({
        serverId: identity.serverId,
        target: { workspaceId: "a", scriptName: "b" },
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow("PREVIEW_ACCESS_UNAVAILABLE");
    expect(createHostedTransport).not.toHaveBeenCalled();
  } finally {
    await new Promise<void>((done) => server.close(() => done()));
  }
});
it("unadvertised arbitrary IPC paths and substituted listen targets are denied before opening", async () => {
  const common = {
    selected: {
      kind: "local" as const,
      home: "fixture",
      listen: "pipe://first",
      socketPath: "second",
    },
    identity,
    target: { workspaceId: "a", scriptName: "b" },
    proof: "fixture-proof",
  };
  await expect(
    openStudioLocalChannel({ ...common, path: STUDIO_LOCAL_AUTHORITY_PATH }),
  ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
});
it("early ready messages are retained and session close owns the authority anchor", async () => {
  const server = createServer();
  const wss = new WebSocketServer({ server });
  let anchorClosed = false;
  wss.on("connection", (ws) => {
    ws.once("close", () => {
      anchorClosed = true;
    });
    ws.send(
      JSON.stringify({
        type: "lyre.studio-local.ready",
        credential: "private-fixture-credential",
        offer: { ...identity, relayEndpoint: "fixture.invalid:443", relayUseTls: true },
      }),
    );
  });
  const socketPath =
    process.platform === "win32"
      ? `\\\\.\\pipe\\studio-ready-${randomUUID()}`
      : `/tmp/studio-ready-${randomUUID()}.sock`;
  await new Promise<void>((done) => server.listen(socketPath, done));
  const close = vi.fn(async () => {});
  const session = { close } as unknown as HostedPreviewSession;
  const open = vi.fn(async () => session);
  const createHostedTransport = vi.fn(() => ({ open, openAppOnly: open }));
  const factory = createStudioLocalOwnerSessionFactory({
    selected: { kind: "local", home: "fixture", listen: `pipe://${socketPath}`, socketPath },
    identity,
    isCurrent: () => true,
    readProof: async () => "fixture-proof",
    createHostedTransport,
  });
  try {
    const result = await factory({
      serverId: identity.serverId,
      target: { workspaceId: "a", scriptName: "b" },
      signal: new AbortController().signal,
    });
    expect(open).toHaveBeenCalledWith(
      expect.objectContaining({ credential: "private-fixture-credential" }),
      { workspaceId: "a", scriptName: "b" },
      expect.any(AbortSignal),
      { persistentFrames: false },
    );
    await result.close();
    await vi.waitFor(() => expect(anchorClosed).toBe(true));
    expect(close).toHaveBeenCalledOnce();
  } finally {
    for (const peer of wss.clients) peer.terminate();
    await new Promise<void>((done) => wss.close(() => done()));
    await new Promise<void>((done) => server.close(() => done()));
  }
});
