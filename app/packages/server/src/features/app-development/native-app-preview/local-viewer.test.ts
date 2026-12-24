import { createServer } from "node:http";
import { connect } from "node:net";
import { rm } from "node:fs/promises";
import path from "node:path";
import { WebSocket } from "ws";
import { expect, test, vi } from "vitest";
import { mountLocalNativePreview, LOCAL_NATIVE_PREVIEW_PATH } from "./local-viewer.js";
import type { NativePreviewChannelAdapter } from "../../mobile-viewer/client-preview/index.js";
import { createTempDir } from "../../../test-utils/temp-dir.js";

const identity = { serverId: "host", daemonPublicKeyB64: "key" };
const headers = { "x-amble-server-id": "host", "x-amble-host-key": "key" };
const request = {
  type: "amble.native.open",
  version: 4,
  credential: "local-owner",
  target: { workspaceId: "workspace", scriptName: "native-ios" },
  targetId: "ios",
  grant: "control",
};
async function fixture(tcp = false) {
  const root = await createTempDir("native-ipc-", { cleanup: "manual" });
  const socketPath =
    process.platform === "win32"
      ? `\\\\.\\pipe\\native-${path.basename(root)}`
      : path.join(root, "viewer.sock");
  const controller = new AbortController();
  const lease = {
    projectId: "project",
    workspaceId: "workspace",
    targetId: "ios",
    deviceId: "local",
    sessionId: "session",
    grantId: "grant",
    generation: 1,
    grant: "control",
    viewport: { width: 750, height: 1334 },
    signal: controller.signal,
    frameChunkRecordBytes: 524320,
    idleV4: true,
    idleDeadlineAt: Date.now() + 300000,
    assertAuthorized: vi.fn(),
    close: vi.fn(),
  };
  const open = vi.fn(async () => lease);
  const message = vi.fn(async () => [JSON.stringify({ ack: true })]);
  const server = createServer();
  const closeMount = mountLocalNativePreview(
    server,
    { open, message } as unknown as NativePreviewChannelAdapter,
    identity,
  );
  await new Promise<void>((resolve) =>
    tcp ? server.listen(0, "127.0.0.1", resolve) : server.listen(socketPath, resolve),
  );
  const peers: WebSocket[] = [];
  const peer = (extra = {}) => {
    const port = typeof server.address() === "object" ? server.address()!.port : 0;
    const ws = new WebSocket(`ws://127.0.0.1${tcp ? `:${port}` : ""}${LOCAL_NATIVE_PREVIEW_PATH}`, {
      ...(!tcp ? { createConnection: () => connect({ path: socketPath }) } : {}),
      headers: { ...headers, ...extra },
    });
    peers.push(ws);
    return ws;
  };
  return {
    open,
    message,
    lease,
    controller,
    peer,
    async close() {
      for (const ws of peers) ws.terminate();
      closeMount();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await rm(root, { recursive: true });
    },
  };
}
const connected = (ws: WebSocket) =>
  new Promise<void>((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });
const closed = (ws: WebSocket) =>
  new Promise<number>((resolve) => ws.once("close", (code) => resolve(code)));
const reply = (ws: WebSocket) =>
  new Promise<Record<string, unknown>>((resolve) =>
    ws.once("message", (data) => resolve(JSON.parse(data.toString()))),
  );

test.each([
  { origin: "https://untrusted.test" },
  { "x-amble-server-id": "other" },
  { "x-amble-host-key": "substituted" },
])("denies IPC identity/origin substitution before adapter admission: %j", async (extra) => {
  const f = await fixture();
  try {
    const ws = f.peer(extra);
    await expect(connected(ws)).rejects.toThrow();
    expect(f.open).not.toHaveBeenCalled();
  } finally {
    await f.close();
  }
});
test("denies real loopback TCP even with pinned identity headers", async () => {
  const f = await fixture(true);
  try {
    await expect(connected(f.peer())).rejects.toThrow();
    expect(f.open).not.toHaveBeenCalled();
  } finally {
    await f.close();
  }
});
test("opens only the native family and closes the exact lease on revocation", async () => {
  const f = await fixture();
  try {
    const ws = f.peer();
    await connected(ws);
    const response = reply(ws);
    ws.send(JSON.stringify(request));
    expect(await response).toMatchObject({
      type: "amble.native.opened",
      version: 4,
      binding: { projectId: "project" },
    });
    expect(f.open).toHaveBeenCalledWith(
      expect.objectContaining({
        transport: "local",
        target: request.target,
        grant: "control",
        principalId: expect.stringMatching(/^local-native-owner:/),
      }),
    );
    const ack = reply(ws);
    ws.send(JSON.stringify({ type: "amble.native.keep-running" }));
    expect(await ack).toEqual({ ack: true });
    const close = closed(ws);
    f.controller.abort();
    expect(await close).toBe(4003);
    await vi.waitFor(() => expect(f.lease.close).toHaveBeenCalled());
  } finally {
    await f.close();
  }
});
test.each([
  { ...request, remote: request.target },
  { ...request, credential: "paired-token" },
  { type: "amble.preview.open", credential: "local-owner" },
])("denies other authority domains and web requests: %j", async (raw) => {
  const f = await fixture();
  try {
    const ws = f.peer();
    await connected(ws);
    const end = closed(ws);
    ws.send(JSON.stringify(raw));
    expect(await end).toBe(4003);
    expect(f.open).not.toHaveBeenCalled();
  } finally {
    await f.close();
  }
});
test("bounds oversized and binary input before dispatch", async () => {
  const f = await fixture();
  try {
    for (const bytes of [Buffer.from("binary"), "x".repeat(17000)]) {
      const ws = f.peer();
      await connected(ws);
      const end = closed(ws);
      ws.send(bytes);
      await end;
    }
    expect(f.open).not.toHaveBeenCalled();
    expect(f.message).not.toHaveBeenCalled();
  } finally {
    await f.close();
  }
});
