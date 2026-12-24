import { EventEmitter, once } from "node:events";
import { Duplex } from "node:stream";
import { createHash } from "node:crypto";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import express from "express";
import { WebSocket } from "ws";
import { afterEach, expect, test, vi } from "vitest";
import { createSigningIdentity, performIdentityOperation } from "@amble/relay/e2ee";
import type { LocalPublishConfiguration } from "@amble/protocol/local-publish";
import {
  BuildDownloadFilesResultSchema,
  BuildDownloadChunkResultSchema,
} from "@amble/protocol/build-download";
import {
  createLocalPublishManager,
  localPublishTarget,
} from "../../store-publishing/local-publish/index.js";
import type {
  PersistedWorkspaceRecord,
  PersistedProjectRecord,
} from "../../../server/workspace-registry.js";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
  verifiedTestIdentity,
} from "../../pairing/client-identity/testing.js";
import { PrivatePreviewHost } from "./host.js";
import { createLocalPublishPreviewAdapters } from "./local-publish.js";
import { createPreviewOwnerRoutes } from "./owner-routes.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const cleanup: Array<() => unknown | Promise<unknown>> = [];
afterEach(async () => {
  for (const close of cleanup.splice(0).toReversed()) await close();
  closeTestSnapshots();
  vi.restoreAllMocks();
});

async function fixture(mode: "static" | "server" | "files" = "static") {
  const directory = await createTempDir("amble-built-delivery-", { cleanup: "manual" });
  cleanup.push(async () => {
    closeTestSnapshots();
    await removeTempDir(directory);
  });
  const cwd = path.join(directory, "project");
  const home = path.join(directory, "home");
  await mkdir(path.join(cwd, "dist"), { recursive: true });
  const timestamp = new Date().toISOString();
  const workspace: PersistedWorkspaceRecord = {
    workspaceId: "workspace",
    projectId: "project",
    cwd,
    kind: "directory",
    displayName: "Fixture",
    title: null,
    branch: null,
    worktreeRoot: null,
    baseBranch: null,
    isAmbleOwnedWorktree: false,
    mainRepoRoot: null,
    createdAt: timestamp,
    updatedAt: timestamp,
    archivedAt: null,
    autoArchivedChangeRequestUrl: null,
    pinnedAt: null,
  };
  const project: PersistedProjectRecord = {
    projectId: "project",
    rootPath: cwd,
    kind: "non_git",
    displayName: "Fixture",
    projectKey: null,
    customName: null,
    customIconRevision: null,
    createdAt: timestamp,
    updatedAt: timestamp,
    archivedAt: null,
  };
  const manager = createLocalPublishManager({
    ambleHome: home,
    workspaces: {
      get: async () => workspace,
      list: async () => [workspace],
      subscribeToMutations: () => () => {},
    },
    projects: { get: async () => project, subscribeToMutations: () => () => {} },
    assertAutomationAllowed: async () => {},
    logger: { info() {}, warn() {}, error() {} },
    limits: { readinessTimeoutMs: 1500, probeTimeoutMs: 150, stopGraceMs: 100, stopForceMs: 1000 },
  });
  cleanup.push(() => manager.dispose());
  await manager.initialize();
  await writeFile(path.join(cwd, "dist/index.html"), "built app release one");
  const bytes = Buffer.alloc(70000, 0x61);
  await writeFile(path.join(cwd, "dist/app.zip"), bytes);
  await writeFile(
    path.join(cwd, "dist/server.cjs"),
    `
const http=require('node:http'),crypto=require('node:crypto');
const server=http.createServer((req,res)=>{res.setHeader('Connection','close');res.end('production:'+req.url)});
server.on('upgrade',(req,s)=>{const accept=crypto.createHash('sha1').update(req.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');s.write('HTTP/1.1 101 Switching Protocols\\r\\nUpgrade: websocket\\r\\nConnection: Upgrade\\r\\nSec-WebSocket-Accept: '+accept+'\\r\\n\\r\\n');let pending=Buffer.alloc(0);s.on('data',b=>{pending=Buffer.concat([pending,b]);while(pending.length>=6){const n=pending[1]&127;if(n>125||pending.length<n+6)return;if((pending[0]&15)===8){s.end();return}const out=Buffer.alloc(n+2);out[0]=129;out[1]=n;for(let i=0;i<n;i++)out[i+2]=pending[i+6]^pending[2+i%4];pending=pending.subarray(n+6);s.write(out)}})});
server.listen(Number(process.env.PORT),process.env.HOST);`,
  );
  const config: LocalPublishConfiguration =
    mode === "server"
      ? {
          appId: "app",
          name: "Built app",
          mode,
          outputDirectory: "dist",
          cadence: { kind: "manual" },
          startCommand: { command: process.execPath, args: ["server.cjs"] },
        }
      : {
          appId: "app",
          name: "Built app",
          mode,
          outputDirectory: "dist",
          cadence: { kind: "manual" },
        };
  const inspect = async () =>
    (await manager.manage({ operation: "inspect", workspaceId: "workspace" })).snapshot;
  await manager.manage({
    operation: "configure",
    workspaceId: "workspace",
    expectedRevision: 0,
    config,
  });
  const build = async () => {
    await manager.manage({ operation: "build", workspaceId: "workspace", appId: "app" });
    await vi.waitFor(
      async () => expect((await inspect()).apps[0]?.lastBuild?.status).toBe("succeeded"),
      { timeout: 6000, interval: 20 },
    );
  };
  await build();
  const target = localPublishTarget("workspace", "app");
  const development = {
    isConfiguredService: vi.fn(async () => false),
    resolve: vi.fn(() => null),
    launch: vi.fn(async () => {}),
    onLeaseRevoked: vi.fn(),
    idleState: vi.fn(() => ({ appRunning: false })),
  };
  const sources = createLocalPublishPreviewAdapters(manager, development);
  const engine = {
    open: vi.fn(async () => ({
      capture: async () => new Uint8Array([255, 216, 255, 217]),
      input: async () => {},
      close: async () => {},
    })),
  };
  const host = new PrivatePreviewHost({
    home,
    pairings: new PairingSnapshot(home),
    serverId: "host",
    ...sources,
    buildDownloads: manager,
    renderedEngine: engine,
    renderedTargetAvailable: async (candidate) => manager.isConfiguredTarget(candidate),
  });
  cleanup.push(() => host.close());
  cleanup.push(manager.subscribeTargetChanges((candidate) => host.targetChanged(candidate)));
  const grant = (downloads = false) =>
    enrollTest(
      host.access,
      host.access.approve(
        "viewer",
        target,
        "start-or-attach",
        undefined,
        undefined,
        downloads ? true : undefined,
      ),
    );
  const request = async (message: unknown) => {
    const peer = peerFor(host);
    try {
      return await peer.exchange(message);
    } finally {
      peer.socket.close();
    }
  };
  const open = async (credential: string) =>
    request({ type: "amble.preview.open", credential }) as Promise<{ token: string }>;
  return {
    home,
    cwd,
    manager,
    target,
    host,
    engine,
    development,
    grant,
    request,
    open,
    build,
    inspect,
    bytes,
    config,
  };
}

function peerFor(host: PrivatePreviewHost) {
  let closed = false;
  const replies: Array<(value: unknown) => void> = [];
  const socket = Object.assign(new EventEmitter(), {
    send: async (raw: string | Uint8Array | ArrayBuffer) => {
      if (closed) throw new Error("Closed test peer");
      const value = typeof raw === "string" ? JSON.parse(raw) : Buffer.from(raw as Uint8Array);
      replies.shift()?.(value);
    },
    close: () => {
      if (!closed) {
        closed = true;
        socket.emit("close");
      }
    },
  });
  host.attachDirect(socket);
  return {
    socket,
    exchange: (message: unknown) =>
      new Promise<unknown>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("No private response")), 2000);
        replies.push((value) => {
          clearTimeout(timer);
          resolve(value);
        });
        socket.emit("message", JSON.stringify(message));
      }),
  };
}

async function privateChannel(
  host: PrivatePreviewHost,
  credential: string,
  token: string,
): Promise<Duplex> {
  let resolveReady: () => void;
  const ready = new Promise<void>((resolve) => {
    resolveReady = resolve;
  });
  const peer = Object.assign(new EventEmitter(), {
    send: async (raw: string | Uint8Array | ArrayBuffer) => {
      if (typeof raw === "string") {
        if (JSON.parse(raw).ready) resolveReady();
        else channel.destroy(new Error(raw));
      } else channel.push(Buffer.from(raw as Uint8Array));
    },
    close: () => {
      channel.push(null);
      peer.emit("close");
    },
  });
  const channel = new Duplex({
    read() {},
    write(chunk, _encoding, callback) {
      peer.emit("message", new Uint8Array(chunk));
      callback();
    },
    destroy(error, callback) {
      peer.emit("close");
      callback(error);
    },
  });
  host.attachDirect(peer);
  peer.emit("message", JSON.stringify({ type: "amble.preview.connect", credential, token }));
  await ready;
  return channel;
}

async function httpThroughPrivate(
  host: PrivatePreviewHost,
  credential: string,
  token: string,
  pathname = "/",
  method = "GET",
  extraHeaders = "",
) {
  const channel = await privateChannel(host, credential, token);
  const chunks: Buffer[] = [];
  channel.on("data", (chunk) => chunks.push(chunk));
  const ended = once(channel, "end");
  channel.write(
    `${method} ${pathname} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n${extraHeaders}\r\n`,
  );
  await ended;
  channel.destroy();
  return Buffer.concat(chunks).toString();
}

test("repeated recipient opens use one warm build; last viewer cleanup and elapsed dev idle do not stop it", async () => {
  const f = await fixture();
  const a = f.grant(),
    b = f.grant();
  const runtime = f.manager.resolvePreviewRuntime(f.target)!;
  const lastBuild = (await f.inspect()).apps[0]!.lastBuild;
  const manage = vi.spyOn(f.manager, "manage");
  const first = await f.open(a.credential),
    second = await f.open(b.credential);
  expect(await httpThroughPrivate(f.host, a.credential, first.token)).toContain(
    "built app release one",
  );
  expect(
    await f.request({ type: "amble.preview.status", credential: b.credential, token: first.token }),
  ).toEqual(denial);
  expect(
    await f.request({
      type: "amble.preview.idle-status",
      credential: a.credential,
      token: first.token,
    }),
  ).toEqual({ active: true, appRunning: true });
  await f.request({ type: "amble.preview.close", credential: a.credential, token: first.token });
  await f.request({ type: "amble.preview.close", credential: b.credential, token: second.token });
  expect(f.manager.resolvePreviewRuntime(f.target)).toEqual(runtime);
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 360000);
  try {
    expect(await f.open(a.credential)).toHaveProperty("token");
  } finally {
    clock.mockRestore();
  }
  expect(manage.mock.calls).not.toContainEqual([expect.objectContaining({ operation: "build" })]);
  expect(f.manager.resolvePreviewRuntime(f.target)).toEqual(runtime);
  expect((await f.inspect()).apps[0]!.lastBuild).toEqual(lastBuild);
  expect(f.development.onLeaseRevoked).not.toHaveBeenCalled();
  expect(f.development.launch).not.toHaveBeenCalled();
});

test("production server API/WebSocket bytes use the admitted private bridge and scoped revocation", async () => {
  const f = await fixture("server");
  const a = f.grant(),
    b = f.grant();
  const first = await f.open(a.credential),
    second = await f.open(b.credential);
  expect(await httpThroughPrivate(f.host, a.credential, first.token, "/api/status")).toContain(
    "production:/api/status",
  );
  const channel = await privateChannel(f.host, a.credential, first.token);
  const ws = new WebSocket("ws://localhost/events", { createConnection: () => channel });
  const errors: unknown[] = [];
  ws.on("error", (error) => errors.push(error));
  await once(ws, "open");
  const reply = once(ws, "message");
  ws.send("interactive app");
  expect((await reply)[0].toString()).toBe("interactive app");
  const closed = once(ws, "close");
  f.host.access.revoke(a.id);
  await closed;
  expect(await httpThroughPrivate(f.host, b.credential, second.token, "/api/status")).toContain(
    "production:/api/status",
  );
  channel.destroy();
});

test("promotion fences old leases; Owner Stop and removed identity cannot be reopened by a viewer", async () => {
  const f = await fixture();
  const grant = f.grant();
  const first = await f.open(grant.credential);
  await writeFile(path.join(f.cwd, "dist/index.html"), "release two");
  await f.build();
  expect(
    await f.request({
      type: "amble.preview.status",
      credential: grant.credential,
      token: first.token,
    }),
  ).toEqual(denial);
  const current = await f.open(grant.credential);
  expect(await httpThroughPrivate(f.host, grant.credential, current.token)).toContain(
    "release two",
  );
  await f.manager.manage({ operation: "stop", workspaceId: "workspace", appId: "app" });
  expect(await f.open(grant.credential)).toEqual(denial);
  expect(f.manager.resolvePreviewRuntime(f.target)).toBeNull();
  await f.manager.manage({
    operation: "remove",
    workspaceId: "workspace",
    appId: "app",
    expectedRevision: (await f.inspect()).revision,
  });
  await expect(
    f.manager.manage({
      operation: "configure",
      workspaceId: "workspace",
      expectedRevision: (await f.inspect()).revision,
      config: f.config,
    }),
  ).rejects.toThrow();
  expect(await f.open(grant.credential)).toEqual(denial);
});

test("real package chunks are explicit, exact-release scoped, bounded and hashed; files landing cannot bypass grant", async () => {
  const f = await fixture("files");
  const normal = f.grant(),
    enabled = f.grant(true);
  const ordinaryLease = await f.open(normal.credential),
    lease = await f.open(enabled.credential);
  const filesRequest = {
    type: "amble.preview.build.files",
    credential: enabled.credential,
    token: lease.token,
  };
  expect(
    await f.request({ ...filesRequest, credential: normal.credential, token: ordinaryLease.token }),
  ).toEqual(denial);
  const manifest = BuildDownloadFilesResultSchema.parse(await f.request(filesRequest));
  expect(manifest.files).toHaveLength(1);
  const file = manifest.files[0];
  const pieces: Buffer[] = [];
  const chunk = {
    type: "amble.preview.build.chunk",
    credential: enabled.credential,
    token: lease.token,
    releaseId: manifest.releaseId,
    fileId: file.fileId,
    offset: 0,
    length: 32768,
  };
  for (let offset = 0; offset < file.size; offset += 32768) {
    const result = BuildDownloadChunkResultSchema.parse(await f.request({ ...chunk, offset }));
    const bytes = Buffer.from(result.dataBase64, "base64");
    expect(bytes.length).toBeLessThanOrEqual(32768);
    pieces.push(bytes);
  }
  expect(Buffer.concat(pieces)).toEqual(f.bytes);
  expect(createHash("sha256").update(Buffer.concat(pieces)).digest("hex")).toBe(file.sha256);
  expect(await f.request({ ...chunk, offset: file.size })).toMatchObject({ dataBase64: "" });
  for (const alteration of [
    { offset: file.size + 1 },
    { length: 32769 },
    { fileId: "a".repeat(64) },
    { releaseId: "unknown" },
    { fileId: "../../../secret" },
  ])
    expect(await f.request({ ...chunk, ...alteration })).toEqual(denial);
  const page = await httpThroughPrivate(f.host, normal.credential, ordinaryLease.token);
  expect(page).toContain("app.zip");
  expect(page).not.toContain('href="app.zip"');
  expect(
    await httpThroughPrivate(f.host, normal.credential, ordinaryLease.token, "/app.zip"),
  ).toContain("404");
  expect(
    await httpThroughPrivate(f.host, normal.credential, ordinaryLease.token, "/app.zip", "HEAD"),
  ).toContain("404");
  expect(
    await httpThroughPrivate(
      f.host,
      normal.credential,
      ordinaryLease.token,
      "/app.zip",
      "GET",
      "Range: bytes=0-31\r\n",
    ),
  ).toContain("404");
  f.host.access.revoke(enabled.id);
  expect(await f.request(chunk)).toEqual(denial);
});

test("in-flight package revocation and runtime replacement never send late package bytes", async () => {
  const f = await fixture("files");
  for (const change of ["revoke", "replace"] as const) {
    const granted = f.grant(true);
    const lease = await f.open(granted.credential);
    const manifest = BuildDownloadFilesResultSchema.parse(
      await f.request({
        type: "amble.preview.build.files",
        credential: granted.credential,
        token: lease.token,
      }),
    );
    const originalRead = f.manager.readDownloadChunk.bind(f.manager);
    const read = vi.spyOn(f.manager, "readDownloadChunk").mockImplementation(async (...args) => {
      const result = await originalRead(...args);
      if (change === "revoke") f.host.access.revoke(granted.id);
      else f.host.targetChanged(f.target);
      return result;
    });
    const result = await f
      .request({
        type: "amble.preview.build.chunk",
        credential: granted.credential,
        token: lease.token,
        releaseId: manifest.releaseId,
        fileId: manifest.files[0].fileId,
        offset: 0,
        length: 32768,
      })
      .catch(() => null);
    expect(result && typeof result === "object" && "dataBase64" in result).toBeFalsy();
    read.mockRestore();
  }
});

test("plain identity link stays strict while negotiated app-only rendered hints use the fixed grant", async () => {
  const f = await fixture();
  const identity = createSigningIdentity();
  const code = f.host.access.approve("Viewer", f.target);
  const grant = f.host.access.enroll(code, verifiedTestIdentity(code, "preview.enroll", identity));
  for (const requested of [false, true]) {
    const peer = peerFor(f.host);
    try {
      const linked = await performIdentityOperation(
        peer.exchange,
        identity,
        "host",
        "preview.link",
        grant.credential,
        {
          type: "amble.preview.link",
          credential: grant.credential,
          ...(requested ? { includePreviewCapabilities: true } : {}),
        },
        { expectLinked: !requested },
      );
      expect(linked).toEqual(
        requested ? { linked: true, renderedPreview: true } : { linked: true },
      );
    } finally {
      peer.socket.close();
    }
  }
  const lease = await f.open(grant.credential);
  const opened = await f.request({
    type: "amble.preview.render.open",
    credential: grant.credential,
    token: lease.token,
    width: 800,
    height: 600,
  });
  expect(opened).toMatchObject({ type: "amble.preview.render.opened" });
  expect(f.engine.open).toHaveBeenCalledWith(
    expect.objectContaining({ port: f.manager.resolvePreviewRuntime(f.target)!.port }),
  );
});

test("owner metadata/team downloads are negotiated; ready build-only teams need no desktop source", async () => {
  const f = await fixture("files");
  f.host.entitlement.update({
    tier: "premium",
    expiresAt: new Date(Date.now() + 60000).toISOString(),
    membershipExpiresAt: new Date(Date.now() + 300000).toISOString(),
  });
  const app = express();
  app.use((req, res, next) => {
    if (req.headers.authorization !== "test-owner") {
      res.sendStatus(401);
      return;
    }
    next();
  });
  app.use(express.json());
  app.use(
    createPreviewOwnerRoutes({
      host: f.host,
      targets: () => f.manager.listPreviewTargets(),
      offer: () => ({}),
    }),
  );
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  cleanup.push(
    () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  );
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No fixture address");
  const request = async (route: string, body?: unknown, authorized = true) =>
    fetch(`http://127.0.0.1:${address.port}${route}`, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        ...(authorized ? { Authorization: "test-owner" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  expect((await request("/?includeBuildDownloads=true", undefined, false)).status).toBe(401);
  expect(await (await request("/")).json()).not.toHaveProperty("buildDownloadsSupported");
  expect(await (await request("/?includeBuildDownloads=true")).json()).toMatchObject({
    buildDownloadsSupported: true,
    targets: [{ ...f.target, publishedBuild: true, buildDownloads: true }],
  });
  const response = await request("/teams/create", {
    name: "Crew",
    expiresInMs: 3600000,
    targets: [f.target],
    allowBuildDownloads: true,
  });
  expect(response.status).toBe(200);
  const { team } = await response.json();
  expect(team).not.toHaveProperty("allowBuildDownloads");
  expect(team).not.toHaveProperty("streamSourceId");
  expect(await (await request("/teams/list", {})).json()).not.toHaveProperty("buildDownloads");
  expect(
    await (await request("/teams/list", { includeBuildDownloads: true })).json(),
  ).toHaveProperty(`buildDownloads.${team.id}`, true);
  expect(await readFile(path.join(f.home, "client-preview-teams.json"), "utf8")).not.toContain(
    "allowBuildDownloads",
  );
  const invite = f.host.teams.createInvitation(team.id);
  const peer = peerFor(f.host);
  try {
    const result = await performIdentityOperation(
      peer.exchange,
      createSigningIdentity(),
      "host",
      "preview.enroll",
      invite.code,
      { type: "amble.preview.enroll", code: invite.code },
    );
    expect(result).toMatchObject({ devices: [{ renderedPreview: true, buildDownloads: true }] });
  } finally {
    peer.socket.close();
  }
  await request("/teams/delete", { teamId: team.id });
  expect(f.host.teams.buildDownloadPreferences()).toEqual({});
});

const denial = { type: "amble.preview.denied", code: "PREVIEW_ACCESS_DENIED" };
