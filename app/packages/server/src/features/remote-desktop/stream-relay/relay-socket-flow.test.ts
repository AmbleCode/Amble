import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { tmpdir } from "node:os";
import path from "node:path";
import { createServer, type Server } from "node:http";
import { afterEach, expect, test } from "vitest";
import { WebSocket, WebSocketServer, type RawData } from "ws";
import { createMockStreamEngine } from "@amble/protocol/remote-desktop.mock";
import type { MockStreamEngineHost } from "@amble/protocol/remote-desktop.mock";
import type { StreamSignal } from "@amble/protocol/remote-desktop";
import { PreviewAccess } from "../../mobile-viewer/client-preview/access.js";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
} from "../../pairing/client-identity/testing.js";
import type { PreviewSocket } from "../../mobile-viewer/client-preview/channel.js";
import { StreamGrants } from "./grants.js";
import { PrivateStreamRelayHost } from "./host.js";
import { removeTempDirSync } from "../../../test-utils/temp-dir.js";

/**
 * Real-socket relay flow: two paired devices on their own WebSocket
 * connections through `PrivateStreamRelayHost`, with the Phase A mock engine.
 * This is the local-relay acceptance shape (paired device credentials, opaque
 * source ids, lease binding, both-way signaling, revocation teardown). It is
 * transport-level evidence, not device or media evidence.
 */

const homes: string[] = [];
const cleanups: Array<() => Promise<void> | void> = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
  closeTestSnapshots();
  for (const home of homes.splice(0)) removeTempDirSync(home);
});

const SOURCE = "unity-my-game";
const SIBLING = "file-notes-doc";

interface Rig {
  port: number;
  host: PrivateStreamRelayHost;
  access: PreviewAccess;
  grants: StreamGrants;
  engine: MockStreamEngineHost;
  deviceA: { id: string; credential: string };
  deviceB: { id: string; credential: string };
  deliverSignal(sessionId: string, signal: StreamSignal): void;
}

function previewSocket(ws: WebSocket): PreviewSocket {
  return {
    send: (data) => {
      ws.send(data);
    },
    close: (code, reason) => ws.close(code, reason),
    on: (event, listener) => {
      ws.on(event, (data?: RawData) =>
        listener(event === "message" && data !== undefined ? data.toString() : undefined),
      );
    },
  };
}

async function startRig(): Promise<Rig> {
  const home = path.join(tmpdir(), randomUUID());
  homes.push(home);
  let host!: PrivateStreamRelayHost;
  const access = new PreviewAccess(new PairingSnapshot(home), (id) => host?.revokeDevice(id));
  const grants = new StreamGrants();
  const engine = createMockStreamEngine().host;
  const viewerSinks = new Map<string, (signal: StreamSignal) => void>();
  host = new PrivateStreamRelayHost({
    serverId: "host",
    access,
    grants,
    engine,
    signals: {
      bindViewer: (sessionId, sink) => {
        viewerSinks.set(sessionId, sink);
        return () => {
          if (viewerSinks.get(sessionId) === sink) viewerSinks.delete(sessionId);
        };
      },
    },
  });
  const target = { workspaceId: "workspace-a", scriptName: "web" };
  const enroll = () => {
    const code = access.approve("Viewer", target);
    const enrolled = enrollTest(access, code);
    return { id: enrolled.id, credential: enrolled.credential };
  };
  const deviceA = enroll();
  const deviceB = enroll();

  const server = createServer();
  const sockets = new WebSocketServer({ server });
  sockets.on("connection", (ws) => host.attach(previewSocket(ws)));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no port");
  cleanups.push(async () => {
    host.close();
    for (const client of sockets.clients) client.terminate();
    await new Promise<void>((resolve) => sockets.close(() => resolve()));
    await closeServer(server);
  });

  return {
    port: address.port,
    host,
    access,
    grants,
    engine,
    deviceA,
    deviceB,
    deliverSignal: (sessionId, signal) => viewerSinks.get(sessionId)?.(signal),
  };
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => resolve());
    server.closeAllConnections();
  });
}

function connect(port: number): Promise<WebSocket> {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`);
  cleanups.push(() => ws.terminate());
  return new Promise((resolve, reject) => {
    ws.once("open", () => resolve(ws));
    ws.once("error", reject);
  });
}

function nextMessage(ws: WebSocket): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const onMessage = (data: RawData) => {
      cleanup();
      resolve(JSON.parse(data.toString()) as Record<string, unknown>);
    };
    const onClose = (code: number) => {
      cleanup();
      reject(new Error(`closed:${code}`));
    };
    const cleanup = () => {
      ws.off("message", onMessage);
      ws.off("close", onClose);
    };
    ws.on("message", onMessage);
    ws.on("close", onClose);
  });
}

async function exchange(
  ws: WebSocket,
  frame: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const response = nextMessage(ws);
  ws.send(JSON.stringify(frame));
  return response;
}

function closeEvent(ws: WebSocket): Promise<{ code: number; reason: string }> {
  return once(ws, "close").then(([code, reason]) => ({ code, reason: String(reason) }));
}

test("two paired devices open independent leases, signal both ways, and revoke alone", async () => {
  const rig = await startRig();
  rig.grants.grant(rig.deviceA.id, SOURCE, "view");
  rig.grants.grant(rig.deviceB.id, SOURCE, "control");
  const controlA = await connect(rig.port);
  const controlB = await connect(rig.port);
  const leaseA = await exchange(controlA, {
    type: "amble.stream.open",
    credential: rig.deviceA.credential,
    sourceId: SOURCE,
    grant: "view",
  });
  expect(typeof leaseA.token).toBe("string");
  expect(leaseA.grant).toBe("view");

  const leaseB = await exchange(controlB, {
    type: "amble.stream.open",
    credential: rig.deviceB.credential,
    sourceId: SOURCE,
    grant: "control",
  });
  expect(typeof leaseB.token).toBe("string");
  expect(leaseB.grant).toBe("control");
  expect(leaseB.token).not.toBe(leaseA.token);
  // Control frames ride short-lived channels (as `openStreamLease` does); the
  // long-lived connect socket carries signaling for the lease.
  controlA.close();
  controlB.close();

  const socketA = await connect(rig.port);
  const socketB = await connect(rig.port);
  const joinA = await exchange(socketA, {
    type: "amble.stream.connect",
    credential: rig.deviceA.credential,
    token: leaseA.token,
  });
  const joinB = await exchange(socketB, {
    type: "amble.stream.connect",
    credential: rig.deviceB.credential,
    token: leaseB.token,
  });
  const sessionA = (joinA.session as { sessionId: string }).sessionId;
  const sessionB = (joinB.session as { sessionId: string }).sessionId;
  expect(sessionA).not.toBe(sessionB);
  expect((joinA.session as { grant: string }).grant).toBe("view");
  expect((joinB.session as { grant: string }).grant).toBe("control");

  // Viewer -> engine over the real socket.
  socketA.send(
    JSON.stringify({
      type: "amble.stream.signal",
      credential: rig.deviceA.credential,
      token: leaseA.token,
      signal: { kind: "answer", sdp: "v=0" },
    }),
  );
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(rig.engine.signalsFor(sessionA)).toBe(1);
  expect(rig.engine.signalsFor(sessionB)).toBe(0);

  // Engine -> viewer routes only to the bound socket.
  const hostSignal = nextMessage(socketB);
  rig.deliverSignal(sessionB, { kind: "offer", sdp: "v=0" });
  expect(await hostSignal).toEqual({
    type: "amble.stream.signal",
    signal: { kind: "offer", sdp: "v=0" },
  });

  // Revoking device A ends A's lease and engine session; B keeps its own.
  const revoked = nextMessage(socketA);
  const closedA = closeEvent(socketA);
  rig.access.revoke(rig.deviceA.id);
  expect(await revoked).toEqual({ type: "amble.stream.revoked" });
  expect(await closedA).toEqual({ code: 4003, reason: "STREAM_REVOKED" });
  expect(rig.engine.getSession(sessionA)).toBeNull();
  expect(rig.engine.getSession(sessionB)?.sourceId).toBe(SOURCE);

  const statusB = await exchange(await connect(rig.port), {
    type: "amble.stream.status",
    credential: rig.deviceB.credential,
    token: leaseB.token,
  });
  expect(statusB).toEqual({ active: true });
});

test("a control grant on one device does not upgrade another device's view lease", async () => {
  const rig = await startRig();
  rig.grants.grant(rig.deviceA.id, SOURCE, "view");
  rig.grants.grant(rig.deviceB.id, SOURCE, "control");
  const control = await connect(rig.port);
  const leaseA = await exchange(control, {
    type: "amble.stream.open",
    credential: rig.deviceA.credential,
    sourceId: SOURCE,
    grant: "view",
  });
  const socketA = await connect(rig.port);
  const joinA = await exchange(socketA, {
    type: "amble.stream.connect",
    credential: rig.deviceA.credential,
    token: leaseA.token,
  });
  const sessionA = (joinA.session as { sessionId: string }).sessionId;
  // Device B's credential cannot ride A's lease token.
  const socketB = await connect(rig.port);
  const forged = await exchange(socketB, {
    type: "amble.stream.connect",
    credential: rig.deviceB.credential,
    token: leaseA.token,
  });
  expect(forged).toEqual({ type: "amble.stream.denied", code: "STREAM_ACCESS_DENIED" });
  // A view session refuses input host-side; the control session on B accepts.
  expect(rig.engine.sendInput(sessionA, { kind: "key", key: "Space", down: true })).toEqual({
    status: "denied",
    code: "STREAM_INPUT_DENIED",
  });
});

test("an arbitrary port or URL cannot enter the relay as a source", async () => {
  const rig = await startRig();
  rig.grants.grant(rig.deviceA.id, SOURCE, "view");
  for (const sourceId of [
    "127.0.0.1:6767",
    "http://127.0.0.1:6767",
    "../../secret",
    "/etc/passwd",
  ]) {
    const denied = await exchange(await connect(rig.port), {
      type: "amble.stream.open",
      credential: rig.deviceA.credential,
      sourceId,
      grant: "view",
    });
    expect(denied).toEqual({ type: "amble.stream.denied", code: "STREAM_ACCESS_DENIED" });
  }
  // Strict admission: a port-shaped extra field is not ignored.
  const extra = await exchange(await connect(rig.port), {
    type: "amble.stream.open",
    credential: rig.deviceA.credential,
    sourceId: SOURCE,
    grant: "view",
    port: 6767,
  });
  expect(extra).toEqual({ type: "amble.stream.denied", code: "STREAM_ACCESS_DENIED" });
});

test("a sibling source echo cannot rebind a lease, and an unknown source is denied", async () => {
  const rig = await startRig();
  rig.grants.grant(rig.deviceA.id, SOURCE, "view");
  const socket = await connect(rig.port);
  const lease = await exchange(socket, {
    type: "amble.stream.open",
    credential: rig.deviceA.credential,
    sourceId: SOURCE,
    grant: "view",
  });
  const connectSocket = await connect(rig.port);
  const sibling = await exchange(connectSocket, {
    type: "amble.stream.connect",
    credential: rig.deviceA.credential,
    token: lease.token,
    sourceId: SIBLING,
  });
  expect(sibling).toEqual({ type: "amble.stream.denied", code: "STREAM_SIBLING_DENIED" });

  const other = await connect(rig.port);
  const unknown = await exchange(other, {
    type: "amble.stream.open",
    credential: rig.deviceA.credential,
    sourceId: "not-a-configured-app",
    grant: "view",
  });
  expect(unknown).toEqual({ type: "amble.stream.denied", code: "STREAM_SIBLING_DENIED" });
});

test("closing a lease ends its engine session and leaves the socket usable", async () => {
  const rig = await startRig();
  rig.grants.grant(rig.deviceA.id, SOURCE, "view");
  const socket = await connect(rig.port);
  const lease = await exchange(socket, {
    type: "amble.stream.open",
    credential: rig.deviceA.credential,
    sourceId: SOURCE,
    grant: "view",
  });
  const viewer = await connect(rig.port);
  const join = await exchange(viewer, {
    type: "amble.stream.connect",
    credential: rig.deviceA.credential,
    token: lease.token,
  });
  const sessionId = (join.session as { sessionId: string }).sessionId;
  const closer = await connect(rig.port);
  const closed = await exchange(closer, {
    type: "amble.stream.close",
    credential: rig.deviceA.credential,
    token: lease.token,
  });
  expect(closed).toEqual({ closed: true });
  expect(rig.engine.getSession(sessionId)).toBeNull();
  const status = await exchange(closer, {
    type: "amble.stream.status",
    credential: rig.deviceA.credential,
    token: lease.token,
  });
  expect(status).toEqual({ type: "amble.stream.denied", code: "STREAM_ACCESS_DENIED" });
});
