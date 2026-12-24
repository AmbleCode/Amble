import { afterEach, expect, it, vi } from "vitest";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createServer } from "node:http";
import { once } from "node:events";
import { WebSocket } from "ws";
import pino from "pino";
import {
  FileBackedProjectRegistry,
  FileBackedWorkspaceRegistry,
} from "../../../server/workspace-registry.js";
import { mountPreviewTestSession, PREVIEW_TEST_SESSION_PATH } from "./index.js";
import { fixtureAgentIds, fixtureNames, fixtureProjectIds, fixtureWorkspaceIds } from "./policy.js";
import type { WebSocketLike, SessionAdmission } from "../../../server/websocket-server.js";
import type { StoredAgentRecord } from "../../../server/agent/agent-storage.js";
import { MockLoadTestAgentClient } from "../../../server/agent/providers/mock-load-test-agent.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const disposals: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const dispose of disposals.splice(0).toReversed()) await dispose();
});
async function fixture(
  onAttach?: (socket: WebSocketLike) => void,
  agent: (id: string) => Promise<StoredAgentRecord | null> = async () => null,
) {
  const home = await createTempDir("amble-session-", { cleanup: "manual" });
  disposals.push(() => removeTempDir(home));
  const logger = pino({ level: "silent" });
  const projectsFile = path.join(home, "projects.json");
  const workspacesFile = path.join(home, "workspaces.json");
  const stamp = new Date().toISOString();
  const entries = fixtureNames.map((name, i) => {
    const cwd = path.join(home, "sample-apps", name);
    return {
      cwd,
      projectId: fixtureProjectIds[i]!,
      workspaceId: fixtureWorkspaceIds[i]!,
      createdAt: stamp,
      updatedAt: stamp,
      archivedAt: null,
      displayName: name,
    };
  });
  for (const entry of entries) await mkdir(entry.cwd, { recursive: true });
  await writeFile(
    projectsFile,
    JSON.stringify(entries.map((entry) => ({ ...entry, rootPath: entry.cwd, kind: "non_git" }))),
  );
  await writeFile(
    workspacesFile,
    JSON.stringify(entries.map((entry) => Object.assign({}, entry, { kind: "directory" }))),
  );
  const projects = new FileBackedProjectRegistry(projectsFile, logger);
  const workspaces = new FileBackedWorkspaceRegistry(workspacesFile, logger);
  const secret = "s".repeat(43);
  const secretFile = path.join(home, "preview-test-bridge.secret");
  await writeFile(secretFile, secret);
  await writeFile(path.join(home, ".preview-test-scenarios-v1"), "1");
  const server = createServer();
  const attached = vi.fn(async (socket: WebSocketLike, _admission: SessionAdmission) => {
    onAttach?.(socket);
  });
  const revoked = vi.fn();
  const close = await mountPreviewTestSession({
    server,
    home,
    secretFile,
    projects,
    workspaces,
    agent,
    pluginsEnabled: () => false,
    attach: attached,
    revoke: revoked,
    logger,
    mockCatalog: () =>
      new MockLoadTestAgentClient().fetchCatalog({ scope: "global", force: false }),
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("TEST_ADDRESS");
  disposals.push(async () => {
    close();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
  return {
    url: `ws://127.0.0.1:${address.port}${PREVIEW_TEST_SESSION_PATH}`,
    secret,
    secretFile,
    projects,
    attached,
    revoked,
  };
}
async function refused(url: string, headers: Record<string, string>) {
  const socket = new WebSocket(url, { headers });
  socket.on("error", () => {});
  return new Promise<number>((resolve, reject) => {
    socket.on("open", () => {
      socket.terminate();
      reject(new Error("Unexpected admission"));
    });
    socket.on("unexpected-response", (_, response) => {
      response.resume();
      socket.terminate();
      resolve(response.statusCode ?? 0);
    });
  });
}
it("requires the fixed secret and rejects a browser Origin even with that secret", async () => {
  const f = await fixture();
  expect(await refused(f.url, {})).toBe(403);
  expect(await refused(f.url, { Authorization: "Bearer wrong" })).toBe(403);
  expect(
    await refused(f.url, { Authorization: `Bearer ${f.secret}`, Origin: "http://127.0.0.1:8086" }),
  ).toBe(403);
  expect(f.attached).not.toHaveBeenCalled();
});
it("serves the built-in Mock catalog without forwarding discovery to the ordinary session", async () => {
  const forwarded = vi.fn();
  const f = await fixture((socket) => socket.on("message", forwarded));
  const socket = new WebSocket(f.url, { headers: { Authorization: `Bearer ${f.secret}` } });
  await once(socket, "open");
  socket.send(
    JSON.stringify({
      type: "hello",
      clientId: "catalog",
      clientType: "browser",
      protocolVersion: 1,
    }),
  );
  const response = once(socket, "message");
  socket.send(
    JSON.stringify({
      type: "session",
      message: { type: "get_providers_snapshot_request", requestId: "catalog" },
    }),
  );
  const frame = JSON.parse(String((await response)[0]));
  expect(
    frame.message.payload.entries.map((entry: { provider: string }) => entry.provider),
  ).toEqual(["mock", "mock-slow"]);
  expect(forwarded).toHaveBeenCalledOnce(); // Only hello reached the ordinary Session.
  socket.terminate();
});
it("admits only the fixed sample permissions and closes live sessions on rotation", async () => {
  const f = await fixture();
  const socket = new WebSocket(f.url, { headers: { Authorization: `Bearer ${f.secret}` } });
  await once(socket, "open");
  expect(f.attached).toHaveBeenCalledOnce();
  const admission = f.attached.mock.calls[0]?.[1];
  expect(admission).toMatchObject({
    principalId: expect.stringMatching(/^preview-test:[0-9a-f]{64}$/),
    permissions: ["workspace.read", "workspace.write", "daemon.read"],
  });
  const closed = once(socket, "close");
  await writeFile(f.secretFile, "r".repeat(43));
  expect((await closed)[0]).toBe(4003);
  expect(f.revoked).toHaveBeenCalledOnce();
  expect(await refused(f.url, { Authorization: `Bearer ${f.secret}` })).toBe(403);
});
it("rejects fixture IDs whose registered root is changed outside the sample", async () => {
  const f = await fixture();
  await f.projects.update(fixtureProjectIds[0]!, (value) => ({
    ...value,
    rootPath: path.dirname(value.rootPath),
  }));
  expect(await refused(f.url, { Authorization: `Bearer ${f.secret}` })).toBe(403);
  expect(f.attached).not.toHaveBeenCalled();
});

it("bounds sequential hello/disconnect identities across the reconnect grace", async () => {
  const f = await fixture((socket) => {
    socket.on("message", () => socket.close(1000, "Fixture hello accepted"));
  });
  for (let i = 0; i < 65; i++) {
    const socket = new WebSocket(f.url, { headers: { Authorization: `Bearer ${f.secret}` } });
    await once(socket, "open");
    const closed = once(socket, "close");
    socket.send(
      JSON.stringify({
        type: "hello",
        clientId: `churn-${i}`,
        clientType: "browser",
        protocolVersion: 1,
      }),
    );
    expect((await closed)[0]).toBe(i < 64 ? 1000 : 4003);
  }
});

it("enforces a fixed daily send budget through the sample socket", async () => {
  const stamp = new Date().toISOString();
  const sampleAgent = async (id: string) =>
    ({
      id,
      provider: "mock",
      workspaceId: fixtureWorkspaceIds[0],
      lastUserMessageAt: stamp,
      config: { model: "ten-second-stream" },
    }) as unknown as StoredAgentRecord;
  const forwarded = vi.fn();
  const f = await fixture((socket) => socket.on("message", forwarded), sampleAgent);
  const socket = new WebSocket(f.url, { headers: { Authorization: `Bearer ${f.secret}` } });
  await once(socket, "open");
  const send = (index: number) =>
    socket.send(
      JSON.stringify({
        type: "session",
        message: {
          type: "send_agent_message_request",
          requestId: `budget-${index}`,
          agentId: [...fixtureAgentIds][0],
          text: "hello",
        },
      }),
    );
  // The socket queues at most 32 frames, so send in small batches and wait for each.
  for (let sent = 0; sent < 200; sent += 20) {
    for (let i = sent; i < sent + 20; i++) send(i);
    // Every frame revalidates the fixture roots, so the wait scales with host load.
    await vi.waitFor(() => expect(forwarded).toHaveBeenCalledTimes(sent + 20), {
      timeout: 30_000,
      interval: 10,
    });
  }
  const closed = once(socket, "close");
  send(200);
  expect((await closed)[0]).toBe(4003);
  expect(forwarded).toHaveBeenCalledTimes(200);
}, 60_000);
it("forwards host-local dictation frames through the sample socket", async () => {
  const forwarded = vi.fn();
  const f = await fixture((socket) => socket.on("message", forwarded));
  const socket = new WebSocket(f.url, { headers: { Authorization: `Bearer ${f.secret}` } });
  await once(socket, "open");
  socket.send(
    JSON.stringify({
      type: "hello",
      clientId: "dictation",
      clientType: "browser",
      protocolVersion: 1,
    }),
  );
  await vi.waitFor(() => expect(forwarded).toHaveBeenCalledTimes(1));
  const message = {
    type: "dictation_stream_start",
    dictationId: "sample-dictation",
    format: "audio/pcm;rate=16000;bits=16",
  };
  socket.send(JSON.stringify({ type: "session", message }));
  await vi.waitFor(() => expect(forwarded).toHaveBeenCalledTimes(2));
  expect(JSON.parse(String(forwarded.mock.calls[1]?.[0]))).toEqual({ type: "session", message });
  socket.terminate();
});
