import { enrollTest } from "../../pairing/client-identity/testing.js";
import { PairingSnapshot, closeTestSnapshots } from "../../pairing/client-identity/testing.js";
import { EventEmitter } from "node:events";
import { rm as originalrm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { TIER_LIMITS } from "../../account-billing/entitlements/tier-limits.js";
import { PreviewClientCapacity } from "./client-capacity.js";
import { PrivatePreviewHost } from "./host.js";
import { createTempDir } from "../../../test-utils/temp-dir.js";

test("host keeps a delivered lease after control close but rolls back a failed delivery", async () => {
  const home = await createTempDir("amble-capacity-test-", { cleanup: "manual" });
  const relative = path.relative(path.resolve(tmpdir()), path.resolve(home));
  if (relative.startsWith("..") || path.isAbsolute(relative))
    throw new Error("Unsafe fixture path");
  const capacity = new PreviewClientCapacity(() => TIER_LIMITS.premium);
  const host = new PrivatePreviewHost({
    pairings: new PairingSnapshot(home),
    serverId: "host",
    home,
    resolve: () => ({ port: 12345, runtimeId: "running-fixture" }),
    isConfiguredService: async () => true,
    launch: async () => {
      throw new Error("attach-only must not launch");
    },
    reserveClient: (id) => capacity.reserve(id),
  });
  const target = { workspaceId: "project", scriptName: "web" };
  host.entitlement.update({
    tier: "premium",
    expiresAt: new Date(Date.now() + 90_000).toISOString(),
    membershipExpiresAt: new Date(Date.now() + 300_000).toISOString(),
  });
  const open = async (credential: string, fail: boolean) => {
    const messages: Record<string, unknown>[] = [];
    await new Promise<void>((resolve) => {
      const socket = Object.assign(new EventEmitter(), {
        send: async (raw: string) => {
          const message = JSON.parse(raw);
          if (fail && message.token) throw new Error("delivery failed");
          messages.push(message);
          // A control client closes after it has received the lease response.
          if (message.token) queueMicrotask(() => socket.close());
        },
        close: () => {
          socket.emit("close");
          resolve();
        },
      });
      host.attach(socket, JSON.stringify({ type: "amble.preview.open", credential }));
    });
    return messages;
  };
  try {
    const a = enrollTest(host.access, host.access.approve("a", target, "attach-only"));
    const b = enrollTest(host.access, host.access.approve("b", target, "attach-only"));
    expect((await open(a.credential, false))[0].token).toEqual(expect.any(String));
    expect(capacity.activeClients).toBe(1);
    expect(await open(b.credential, true)).toEqual([
      { type: "amble.preview.denied", code: "PREVIEW_ACCESS_DENIED" },
    ]);
    expect(capacity.activeClients).toBe(1);
    host.access.revoke(a.id);
    expect(capacity.activeClients).toBe(0);
  } finally {
    host.close();
    await rm(home, { recursive: true, force: true });
  }
});

test("Free local preview opens without consuming its remote preview capacity", async () => {
  const home = await createTempDir("amble-free-local-", { cleanup: "manual" });
  const capacity = new PreviewClientCapacity(() => TIER_LIMITS.free);
  const host = new PrivatePreviewHost({
    pairings: new PairingSnapshot(home),
    serverId: "host",
    home,
    resolve: () => ({ port: 12345, runtimeId: "running-fixture" }),
    isConfiguredService: async () => true,
    launch: async () => {
      throw new Error("attach-only must not launch");
    },
    reserveClient: (id, _target, remote) => capacity.reserve(id, remote),
  });
  const target = { workspaceId: "project", scriptName: "web" };
  host.entitlement.update(null);
  const grant = enrollTest(host.access, host.access.approve("phone", target, "attach-only"));
  const request = (attach: (socket: EventEmitter) => void) =>
    new Promise<Record<string, unknown>>((resolve) => {
      const socket = Object.assign(new EventEmitter(), {
        send: async (raw: string) => resolve(JSON.parse(raw)),
        close: () => socket.emit("close"),
      });
      attach(socket);
      socket.emit(
        "message",
        JSON.stringify({ type: "amble.preview.open", credential: grant.credential }),
      );
    });
  try {
    expect(host.entitlement.tier()).toBe("free");
    expect(host.entitlement.limits().previewClients).toBe(1);
    expect(await request((socket) => host.attachLocal(socket))).toMatchObject({
      token: expect.any(String),
    });
    // Local preview never consumes the remote cap.
    expect(capacity.activeClients).toBe(0);
  } finally {
    host.close();
    await rm(home, { recursive: true, force: true });
  }
});

const rm: typeof originalrm = (...args) => {
  closeTestSnapshots();
  return originalrm(...args);
};
