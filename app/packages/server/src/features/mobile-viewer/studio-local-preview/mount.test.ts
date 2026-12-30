import { createServer } from "node:http";
import { connect } from "node:net";
import { randomUUID } from "node:crypto";
import { expect, test, vi } from "vitest";
import { WebSocket } from "ws";
import { StudioLocalPreviewAuthorities, mountStudioLocalPreview } from "./index.js";
import {
  STUDIO_LOCAL_AUTHORITY_PATH,
  STUDIO_LOCAL_CHANNEL_PATH,
  encodeStudioLocalTarget,
} from "./target.js";
import { startOwnerListener } from "../../../server/owner-ipc.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const identity = { serverId: "fixture-host", daemonPublicKeyB64: "fixture-host-key" };
const target = { workspaceId: "project-a", scriptName: "web" };
const offer = { ...identity, relayEndpoint: "fixture.invalid:443", relayUseTls: true };
async function fixture() {
  const server = createServer();
  // The same feature on a pipe that is not the owner listener.
  const plain = createServer();
  const tcp = createServer();
  const authorities = new StudioLocalPreviewAuthorities();
  const socketPath =
    process.platform === "win32"
      ? `\\\\.\\pipe\\amble-studio-local-${randomUUID()}`
      : `/tmp/amble-studio-local-${randomUUID()}.sock`;
  let available = true;
  const attachLocal = vi.fn(
    (
      socket: Parameters<Parameters<typeof mountStudioLocalPreview>[1]["host"]["attachLocal"]>[0],
    ) => {
      socket.on("message", () => {});
    },
  );
  const revokeStudioLocalPrincipal = vi.fn();
  const isConfiguredTarget = vi.fn(async () => available);
  const deps = {
    identity,
    authorities,
    isConfiguredTarget,
    offer: () => offer,
    host: { attachLocal, revokeStudioLocalPrincipal },
  };
  const off = mountStudioLocalPreview(server, deps);
  const offPlain = mountStudioLocalPreview(plain, deps);
  const offTcp = mountStudioLocalPreview(tcp, deps);
  const home = await createTempDir("studio-local-owner-", { cleanup: "manual" });
  const owner = (await startOwnerListener(home, server))!;
  await new Promise<void>((resolve) => plain.listen(socketPath, resolve));
  await new Promise<void>((resolve) => tcp.listen(0, "127.0.0.1", resolve));
  const peers: WebSocket[] = [];
  const readyData = new Map<WebSocket, string>();
  const headers = (changes: Record<string, string> = {}) => ({
    "x-amble-server-id": identity.serverId,
    "x-amble-host-key": identity.daemonPublicKeyB64,
    "x-amble-studio-target": encodeStudioLocalTarget(target),
    ...changes,
  });
  const open = (
    path = STUDIO_LOCAL_AUTHORITY_PATH,
    provided = headers(),
    via: "owner" | "plain" | "tcp" = "owner",
  ) => {
    const port = (tcp.address() as import("node:net").AddressInfo).port;
    const local = via === "owner" ? owner.endpoint : socketPath;
    const ws = new WebSocket(
      via === "tcp" ? `ws://127.0.0.1:${port}${path}` : `ws+unix:/fixture:${path}`,
      {
        ...(via === "tcp" ? {} : { createConnection: () => connect(local) }),
        headers: provided,
        handshakeTimeout: 1000,
      },
    );
    peers.push(ws);
    ws.on("error", () => {});
    ws.on("message", (raw) => readyData.set(ws, raw.toString()));
    return new Promise<WebSocket>((resolve, reject) => {
      ws.once("open", () => resolve(ws));
      ws.once("error", () => reject(new Error("DENIED")));
      ws.once("unexpected-response", () => {
        ws.terminate();
        reject(new Error("DENIED"));
      });
    });
  };
  return {
    authorities,
    attachLocal,
    revokeStudioLocalPrincipal,
    isConfiguredTarget,
    headers,
    open,
    ready: (ws: WebSocket) =>
      readyData.has(ws)
        ? Promise.resolve(readyData.get(ws)!)
        : new Promise<string>((resolve) => ws.once("message", (raw) => resolve(raw.toString()))),
    dispose: () => off(),
    withdraw: () => {
      available = false;
    },
    close: async () => {
      off();
      offPlain();
      offTcp();
      for (const peer of peers) peer.terminate();
      authorities.close();
      await owner.close();
      await removeTempDir(home);
      await new Promise<void>((resolve) => plain.close(() => resolve()));
      await new Promise<void>((resolve) => tcp.close(() => resolve()));
    },
  };
}

test("registry credentials are ephemeral and exact target/current-authority bound", () => {
  const registry = new StudioLocalPreviewAuthorities();
  let live = true;
  const scope = registry.register(target, () => live);
  expect(registry.authenticate(scope.credential, target)?.principalId).toBe(scope.principalId);
  expect(
    registry.authenticate(scope.credential, { ...target, workspaceId: "project-b" }),
  ).toBeNull();
  expect(registry.allows(scope.principalId, { ...target, scriptName: "other" })).toBe(false);
  live = false;
  expect(registry.authenticate(scope.credential, target)).toBeNull();
  live = true;
  scope.release();
  expect(registry.allows(scope.principalId, target)).toBe(false);
  registry.close();
  expect(() => registry.register(target, () => true)).toThrow("PREVIEW_ACCESS_DENIED");
});
test.each(["Origin", "x-amble-server-id", "x-amble-host-key", "x-amble-studio-target"])(
  "rejects %s substitution before configured-target dispatch",
  async (name) => {
    const f = await fixture();
    try {
      await expect(
        f.open(STUDIO_LOCAL_AUTHORITY_PATH, f.headers({ [name]: "wrong" })),
      ).rejects.toThrow("DENIED");
      expect(f.isConfiguredTarget).not.toHaveBeenCalled();
      expect(f.attachLocal).not.toHaveBeenCalled();
    } finally {
      await f.close();
    }
  },
);
test.each(["plain", "tcp"] as const)(
  "a %s connection that is not the owner listener is denied with a correct pin",
  async (via) => {
    const f = await fixture();
    try {
      for (const path of [STUDIO_LOCAL_AUTHORITY_PATH, STUDIO_LOCAL_CHANNEL_PATH])
        await expect(f.open(path, f.headers(), via)).rejects.toThrow("DENIED");
      expect(f.isConfiguredTarget).not.toHaveBeenCalled();
      expect(f.attachLocal).not.toHaveBeenCalled();
    } finally {
      await f.close();
    }
  },
);
test("withdrawn target cannot obtain an authority; malformed target never dispatches", async () => {
  const f = await fixture();
  try {
    f.withdraw();
    await expect(f.open()).rejects.toThrow("DENIED");
    expect(f.attachLocal).not.toHaveBeenCalled();
  } finally {
    await f.close();
  }
});
test.each(["target withdrawal", "feature disposal"])(
  "%s retires the authority anchor and revokes its host principal",
  async (cause) => {
    const f = await fixture();
    try {
      await f.open();
      if (cause === "target withdrawal") f.withdraw();
      else f.dispose();
      await vi.waitFor(() => expect(f.revokeStudioLocalPrincipal).toHaveBeenCalledOnce(), {
        timeout: 1800,
      });
      expect(f.revokeStudioLocalPrincipal.mock.calls[0][0]).toMatch(/^studio-local:/);
    } finally {
      await f.close();
    }
  },
);
test("an IPC data channel cannot issue generic HTTP/native/execute frames", async () => {
  const f = await fixture();
  try {
    const anchor = await f.open();
    const authority = JSON.parse(await f.ready(anchor));
    const ws = await f.open(STUDIO_LOCAL_CHANNEL_PATH);
    const ended = new Promise<void>((resolve) => ws.once("close", () => resolve()));
    ws.send(
      JSON.stringify({
        type: "lyre.preview.connect",
        credential: authority.credential,
        remote: target,
        token: "not-a-lease",
      }),
    );
    await ended;
    expect(f.attachLocal).toHaveBeenCalledOnce();
    expect(f.revokeStudioLocalPrincipal).not.toHaveBeenCalled();
  } finally {
    await f.close();
  }
});
