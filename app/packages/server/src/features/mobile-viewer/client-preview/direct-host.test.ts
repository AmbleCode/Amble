import { enrollTest } from "../../pairing/client-identity/testing.js";
import { PairingSnapshot, closeTestSnapshots } from "../../pairing/client-identity/testing.js";
import { EventEmitter } from "node:events";
import { rm as originalrm } from "node:fs/promises";
import { expect, test } from "vitest";
import { PrivatePreviewHost } from "./host.js";
import { createTempDir } from "../../../test-utils/temp-dir.js";

test("direct app-viewer leases survive billing expiry but cannot cross IPC/relay or revocation", async () => {
  const home = await createTempDir("amble-direct-host-", { cleanup: "manual" });
  const target = { workspaceId: "app", scriptName: "web" };
  const host = new PrivatePreviewHost({
    pairings: new PairingSnapshot(home),
    serverId: "host",
    home,
    resolve: () => ({ port: 1234, runtimeId: "instance" }),
    isConfiguredService: async () => true,
    launch: async () => {
      throw new Error("unexpected launch");
    },
  });
  const request = (route: "direct" | "local" | "relay", input: unknown) => {
    const socket = Object.assign(new EventEmitter(), {
      send: async (raw: string) => {
        queueMicrotask(() => socket.close());
        socket.emit("response", JSON.parse(raw));
      },
      close: () => {
        socket.emit("close");
      },
    });
    const response = new Promise<Record<string, unknown>>((resolve) =>
      socket.once("response", resolve),
    );
    if (route === "direct") host.attachDirect(socket);
    else if (route === "local") host.attachLocal(socket);
    else host.attach(socket);
    socket.emit("message", JSON.stringify(input));
    return response;
  };
  try {
    const grant = enrollTest(host.access, host.access.approve("phone", target, "attach-only"));
    const open = { type: "amble.preview.open", credential: grant.credential };
    const lease = await request("direct", open);
    expect(lease.token).toEqual(expect.any(String));
    expect(host.inactivityRoute(target, "instance")).toBe("local");
    expect(host.inactivityRoute(target, "foreign-runtime")).toBe("unknown");
    const status = {
      type: "amble.preview.status",
      credential: grant.credential,
      token: lease.token,
    };
    host.entitlement.update(null);
    expect(await request("direct", status)).toEqual({ active: true });
    // A Free host refuses the relay for its plan before it looks at the direct lease.
    expect((await request("relay", status)).code).toBe("PREVIEW_PAID_REQUIRED");
    expect((await request("local", status)).code).toBe("PREVIEW_ACCESS_DENIED");
    host.entitlement.update({
      tier: "premium",
      expiresAt: new Date(Date.now() + 90000).toISOString(),
      membershipExpiresAt: new Date(Date.now() + 300000).toISOString(),
    });
    expect((await request("relay", status)).code).toBe("PREVIEW_ACCESS_DENIED");
    expect((await request("direct", { ...open, remote: target })).code).toBe(
      "PREVIEW_ACCESS_DENIED",
    );
    expect((await request("relay", { ...open, local: true })).code).toBe("PREVIEW_ACCESS_DENIED");
    host.access.revoke(grant.id);
    expect((await request("direct", status)).code).toBe("PREVIEW_ACCESS_DENIED");
  } finally {
    host.close();
    await rm(home, { recursive: true, force: true });
  }
});

test("listener withdrawal cannot issue a late lease after asynchronous runtime validation", async () => {
  const home = await createTempDir("amble-direct-withdraw-", { cleanup: "manual" });
  let resume!: () => void;
  const pending = new Promise<void>((resolve) => {
    resume = resolve;
  });
  const host = new PrivatePreviewHost({
    pairings: new PairingSnapshot(home),
    serverId: "host",
    home,
    resolve: () => ({ port: 1234, runtimeId: "instance" }),
    isConfiguredService: async () => {
      await pending;
      return true;
    },
    launch: async () => {},
  });
  const grant = enrollTest(
    host.access,
    host.access.approve("phone", { workspaceId: "app", scriptName: "web" }, "attach-only"),
  );
  const response = new Promise<Record<string, unknown>>((resolve) => {
    const peer = Object.assign(new EventEmitter(), {
      send: async (raw: string) => resolve(JSON.parse(raw)),
      close: () => {
        peer.emit("close");
      },
    });
    host.attachDirect(peer);
    peer.emit(
      "message",
      JSON.stringify({ type: "amble.preview.open", credential: grant.credential }),
    );
  });
  try {
    await Promise.resolve();
    host.revokeDirectSessions();
    resume();
    expect(await response).toEqual({ type: "amble.preview.denied", code: "PREVIEW_ACCESS_DENIED" });
  } finally {
    host.close();
    await rm(home, { recursive: true, force: true });
  }
});

const rm: typeof originalrm = (...args) => {
  closeTestSnapshots();
  return originalrm(...args);
};
