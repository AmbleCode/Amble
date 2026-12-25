import { once } from "node:events";
import { mkdirSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { WebSocket, WebSocketServer } from "ws";
import {
  PairingSnapshot,
  closeTestSnapshots,
  identityWireRequest,
} from "../../pairing/client-identity/testing.js";
import { createPreviewAccessManagement } from "./access-management.js";
import { PrivatePreviewHost } from "./host.js";
import {
  SharedContentItems,
  createSharedContentPreviewAdapters,
  type SharedContentAddons,
} from "./shared-content.js";
import type { PreviewSocket } from "./channel.js";
import type { PreviewTarget } from "./sessions.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const cleanups: Array<() => Promise<void> | void> = [];
const homes: string[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
  // Pairing stores hold their files open until this.
  closeTestSnapshots();
  for (const home of homes.splice(0)) removeTempDirSync(home);
});

const VIDEO = Buffer.from("0123456789-the-chosen-video");
const workspaceId = "project";
const offer = {
  version: 2 as const,
  serverId: "host",
  daemonPublicKeyB64: "key",
  direct: { kind: "lan-e2ee-v1" as const, address: "192.168.1.8", port: 6791 },
};
const allowed = () => {};

/** A stand-in add-on with two finished videos on disk; the owner only ever picks the first. */
function addon(home: string) {
  const data = path.join(home, "plugin-data", "video-editor");
  mkdirSync(path.join(data, "media", "p"), { recursive: true });
  writeFileSync(path.join(data, "media", "p", "chosen.mp4"), VIDEO);
  writeFileSync(path.join(data, "media", "p", "other.mp4"), "someone else's cut");
  const listeners = new Set<() => void>();
  const state = { running: true };
  const item = (id: string, file: string, bytes: number) => ({
    id,
    title: `Holiday <${id}>`,
    kind: "video",
    file,
    mimeType: "video/mp4",
    bytes,
    durationSeconds: 3,
    createdAt: "2026-12-13T00:00:00.000Z",
  });
  const port: SharedContentAddons = {
    isRunning: () => state.running,
    list: async () => ({
      items: [
        item("chosen", "media/p/chosen.mp4", VIDEO.length),
        item("other", "media/p/other.mp4", 18),
      ],
    }),
    dataDirectory: () => data,
    onChange: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return {
    port,
    data,
    turn(running: boolean) {
      state.running = running;
      for (const listener of listeners) listener();
    },
  };
}

function setup(home = createTempDirSync("amble-shared-content-", { cleanup: "manual" })) {
  if (!homes.includes(home)) homes.push(home);
  const fake = addon(home);
  const live = { workspace: true };
  const items = new SharedContentItems({
    home,
    addons: fake.port,
    hostName: () => "Studio <computer>",
    projectIdFor: async () => (live.workspace ? "project-id" : null),
  });
  cleanups.push(() => items.dispose());
  const relayTime = vi.fn(async () => ({ allowed: () => true, release: () => {} }));
  const appSources = {
    isConfiguredService: vi.fn(async () => true),
    resolve: vi.fn(() => null),
    launch: vi.fn(async () => {}),
  };
  const host = new PrivatePreviewHost({
    home,
    serverId: "host",
    pairings: new PairingSnapshot(home),
    remoteAccessTime: { open: relayTime },
    ...createSharedContentPreviewAdapters(items, appSources),
  });
  cleanups.push(() => host.close());
  // The same two connections the composition makes.
  items.onUnavailable((target) => {
    host.access.cancel(target);
    host.targetChanged(target, true);
  });
  host.access.onRevocation(() =>
    items.prune(
      (target) => host.access.grantIdsFor(target).length > 0 || host.access.hasInvitation(target),
    ),
  );
  host.entitlement.update({
    tier: "premium",
    expiresAt: new Date(Date.now() + 90_000).toISOString(),
    membershipExpiresAt: new Date(Date.now() + 300_000).toISOString(),
  });
  const management = createPreviewAccessManagement({
    host,
    targets: async () => [],
    available: async () => false,
    sharedContent: items,
    offer: () => offer,
  });
  return { home, items, host, management, fake, live, relayTime, appSources };
}

async function chosen(f: ReturnType<typeof setup>) {
  const [item] = await f.management.content(workspaceId, allowed);
  return item!;
}

async function share(f: ReturnType<typeof setup>) {
  const item = await chosen(f);
  const target = { workspaceId, scriptName: item.scriptName };
  const invitation = await f.management.approve({ ...target, label: "Friend" }, allowed);
  return { item, target, ...invitation };
}

/** One HTTP request straight at the item's loopback server. */
function get(
  f: ReturnType<typeof setup>,
  target: PreviewTarget,
  url: string,
  options: { method?: string; headers?: Record<string, string>; port?: number } = {},
) {
  const port = options.port ?? f.items.resolve(target)!.port;
  return new Promise<{ status: number; body: string; headers: Record<string, unknown> }>(
    (resolve, reject) => {
      const request = httpRequest(
        { ...options, host: "127.0.0.1", path: url, port },
        (response) => {
          const chunks: Buffer[] = [];
          response.on("data", (chunk: Buffer) => chunks.push(chunk));
          response.on("end", () =>
            resolve({
              status: response.statusCode!,
              body: Buffer.concat(chunks).toString(),
              headers: response.headers,
            }),
          );
        },
      );
      request.on("error", reject);
      request.end();
    },
  );
}

test("lists items without host file names and serves only the chosen one", async () => {
  const f = setup();
  const listed = await f.management.content(workspaceId, allowed);
  expect(listed).toHaveLength(2);
  expect(JSON.stringify(listed)).not.toContain("media/");
  const { target } = await share(f);

  const page = await get(f, target, "/");
  expect(page.status).toBe(200);
  expect(page.body).toContain('<video src="video"');
  expect(page.body).toContain("Holiday &lt;chosen&gt;");
  expect(page.body).toContain("Watch only");
  expect(page.body).toContain("From <bdi>Studio &lt;computer&gt;</bdi>");
  const french = await get(f, target, "/", {
    headers: { "accept-language": "fr-CA,fr;q=0.9,en;q=0.8" },
  });
  expect(french.body).toContain('lang="fr"');
  expect(french.body).toContain("Visionnage seul");
  expect(page.headers["content-security-policy"]).toContain("default-src 'none'");

  expect((await get(f, target, "/video")).body).toBe(VIDEO.toString());
  const range = await get(f, target, "/video", { headers: { range: "bytes=2-5" } });
  expect([range.status, range.body, range.headers["content-range"]]).toEqual([
    206,
    "2345",
    `bytes 2-5/${VIDEO.length}`,
  ]);
  expect((await get(f, target, "/video", { headers: { range: "bytes=-5" } })).body).toBe("video");
  expect((await get(f, target, "/video", { headers: { range: "bytes=999-" } })).status).toBe(416);
  expect((await get(f, target, "/video", { method: "HEAD" })).body).toBe("");

  for (const url of ["/other.mp4", "/media/p/other.mp4", "/video/../other.mp4", "/api", "/ws"])
    expect((await get(f, target, url)).body).not.toContain("someone else");
  expect((await get(f, target, "/media/p/other.mp4")).status).toBe(404);
  expect((await get(f, target, "/", { method: "POST" })).status).toBe(405);
  expect((await get(f, target, "/", { headers: { host: "evil.example" } })).status).toBe(403);
});

test("never serves a file outside the add-on's data or one that changed", async () => {
  const f = setup();
  const { target } = await share(f);
  const { port } = f.items.resolve(target)!;
  writeFileSync(path.join(f.fake.data, "media", "p", "chosen.mp4"), "replaced with other bytes");
  await expect(f.items.confirm(target)).resolves.toBe(false);
  expect((await get(f, target, "/video", { port })).status).toBe(404);
  expect(f.items.resolve(target)).toBeNull();
  await expect(share(f)).rejects.toThrow("PREVIEW_TARGET_DENIED");
});

test("refuses unknown items and any grant beyond watching", async () => {
  const f = setup();
  const item = await chosen(f);
  const base = { workspaceId, scriptName: item.scriptName, label: "Friend" };
  await expect(
    f.management.approve({ ...base, scriptName: `${item.scriptName}-forged` }, allowed),
  ).rejects.toThrow("PREVIEW_TARGET_DENIED");
  await expect(
    f.management.approve({ ...base, streamScope: { sourceId: "desktop" } } as never, allowed),
  ).rejects.toThrow();
  expect(f.host.access.list()).toEqual([]);
});

/** A guest connecting through the host's relay entry or its local entry. */
async function wire(f: ReturnType<typeof setup>, entry: "relay" | "local") {
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  server.on("connection", (peer) => {
    const socket: PreviewSocket = {
      send: (data) =>
        new Promise<void>((resolve, reject) =>
          peer.send(data, (error) => {
            if (error) reject(error);
            else resolve();
          }),
        ),
      close: (code, reason) => peer.close(code, reason),
      on: (event, listener) => {
        if (event === "message")
          peer.on("message", (data, binary) => listener(binary ? data : data.toString()));
        else peer.on(event, listener);
      },
    };
    if (entry === "relay") f.host.attach(socket);
    else f.host.attachLocal(socket);
  });
  await once(server, "listening");
  const clients: WebSocket[] = [];
  cleanups.push(async () => {
    for (const client of clients) client.terminate();
    for (const peer of server.clients) peer.terminate();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected listener");
  return async (input: unknown) => {
    const peer = new WebSocket(`ws://127.0.0.1:${address.port}`);
    clients.push(peer);
    peer.on("error", () => {});
    await once(peer, "open");
    const result = (await identityWireRequest(async (message) => {
      const response = once(peer, "message");
      peer.send(JSON.stringify(message));
      const [bytes] = await response;
      return JSON.parse(bytes.toString());
    }, input)) as Record<string, string>;
    return { peer, result };
  };
}

async function watch(
  request: Awaited<ReturnType<typeof wire>>,
  credential: string,
): Promise<{ peer: WebSocket; text: string }> {
  const lease = await request({ type: "amble.preview.open", credential });
  expect(lease.result.token).toBeTypeOf("string");
  const view = await request({
    type: "amble.preview.connect",
    credential,
    token: lease.result.token,
  });
  expect(view.result.ready).toBe(true);
  const reply = once(view.peer, "message");
  view.peer.send(Buffer.from("GET /video HTTP/1.1\r\nhost: localhost\r\nrange: bytes=0-9\r\n\r\n"));
  return { peer: view.peer, text: String((await reply)[0]) };
}

test.each(["relay", "local"] as const)(
  "a %s guest watches the item, reconnects, and loses it when revoked",
  async (entry) => {
    const f = setup();
    const { code, target } = await share(f);
    const request = await wire(f, entry);
    const { result } = await request({ type: "amble.preview.enroll", code });
    const first = await watch(request, result.credential);
    expect(first.text).toContain("206 Partial Content");
    expect(first.text.endsWith("0123456789")).toBe(true);
    first.peer.close();
    expect((await watch(request, result.credential)).text).toContain("0123456789");
    // Only relayed viewing is metered, exactly as for a shared app.
    expect(f.relayTime.mock.calls.length > 0).toBe(entry === "relay");
    expect(f.appSources.launch).not.toHaveBeenCalled();
    expect(f.appSources.isConfiguredService).not.toHaveBeenCalled();

    const live = await watch(request, result.credential);
    const closed = once(live.peer, "close");
    const [device] = f.host.access.list();
    f.management.revoke({ deviceId: device!.id }, allowed);
    await closed;
    const denied = await request({ type: "amble.preview.open", credential: result.credential });
    expect(denied.result.type).toBe("amble.preview.denied");
    expect(f.items.resolve(target)).toBeNull();
  },
);

test("turning the add-on off cuts viewers off at once, and on again restores the grant", async () => {
  const f = setup();
  const { code, target } = await share(f);
  const request = await wire(f, "relay");
  const { result } = await request({ type: "amble.preview.enroll", code });
  const live = await watch(request, result.credential);
  const closed = once(live.peer, "close");
  f.fake.turn(false);
  await closed;
  expect(f.items.resolve(target)).toBeNull();
  const off = await request({ type: "amble.preview.open", credential: result.credential });
  expect(off.result.type).toBe("amble.preview.denied");
  await expect(f.management.content(workspaceId, allowed)).resolves.toEqual([]);

  f.fake.turn(true);
  await vi.waitFor(() => expect(f.items.resolve(target)).not.toBeNull());
  expect((await watch(request, result.credential)).text).toContain("0123456789");
});

test("an archived workspace stops sharing", async () => {
  const f = setup();
  const { target } = await share(f);
  f.live.workspace = false;
  await f.items.reconcile();
  expect(f.items.resolve(target)).toBeNull();
});

test("the choice survives a host restart", async () => {
  const f = setup();
  const { target } = await share(f);
  f.items.dispose();
  const restarted = setup(f.home);
  await vi.waitFor(() => expect(restarted.items.resolve(target)).not.toBeNull());
});
