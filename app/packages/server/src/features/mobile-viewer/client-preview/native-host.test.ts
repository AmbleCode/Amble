import { EventEmitter } from "node:events";
import { afterEach, expect, test, vi } from "vitest";
import {
  NativePreviewOpenedSchema,
  NativePreviewOpenedV3Schema,
  NativePreviewOpenedV4Schema,
  NATIVE_PREVIEW_FRAME_CHUNK_BYTES,
  NATIVE_PREVIEW_FRAME_CHUNK_HEADER_BYTES,
  NATIVE_PREVIEW_FRAME_CHUNK_RECORD_BYTES,
  NATIVE_PREVIEW_MAX_FRAME_BYTES,
} from "@getpaseo/protocol/native-preview";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
} from "../../pairing/client-identity/testing.js";
import {
  PrivatePreviewHost,
  type NativePreviewChannelAdapter,
  type NativePreviewLease,
} from "./host.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
import { createNativePreviewChannelAdapter } from "../../app-development/native-app-preview/channel.js";

const homes: string[] = [];
afterEach(async () => {
  closeTestSnapshots();
  for (const home of homes.splice(0)) await removeTempDir(home);
});

function lease(): NativePreviewLease {
  const controller = new AbortController();
  return {
    sessionId: "session-1",
    grantId: "grant-1",
    projectId: "project-1",
    workspaceId: "workspace-1",
    targetId: "sim-1",
    deviceId: "device-1",
    generation: 1,
    grant: "view",
    viewport: { width: 768, height: 432 },
    signal: controller.signal,
    assertAuthorized: vi.fn(),
    close: vi.fn(() => controller.abort()),
  };
}

async function fixture(
  native?: NativePreviewChannelAdapter,
  remote = false,
  nativeScope: { projectId: string; targetId: string; grant: "view" | "control" } | null = {
    projectId: "project-1",
    targetId: "sim-1",
    grant: "control",
  },
  remoteActive = true,
  nativeVideo?: ConstructorParameters<typeof PrivatePreviewHost>[0]["nativeVideo"],
  idleSettings?: ConstructorParameters<typeof PrivatePreviewHost>[0]["idleSettings"],
  remoteAccessTime?: ConstructorParameters<typeof PrivatePreviewHost>[0]["remoteAccessTime"],
) {
  const home = await createTempDir("amble-native-host-", { cleanup: "manual" });
  homes.push(home);
  const target = { workspaceId: "workspace-1", scriptName: "app" };
  const pairings = new PairingSnapshot(home);
  const host = new PrivatePreviewHost({
    remoteAccessTime,
    pairings,
    serverId: "host",
    home,
    resolve: () => ({ port: 1234, runtimeId: "runtime" }),
    isConfiguredService: async () => true,
    launch: async () => ({}),
    native,
    nativeVideo,
    ...(idleSettings ? { idleSettings } : {}),
    ...(remote
      ? {
          remote: {
            authenticate: async () => "remote-user",
            isActive: () => remoteActive,
          },
        }
      : {}),
  });
  const approved = enrollTest(
    host.access,
    host.access.approve("device-1", target, "attach-only", nativeScope ?? undefined),
  );
  return {
    host,
    target,
    credential: approved.credential,
    id: approved.id,
    pairings,
  };
}

function createSocket() {
  const socket = Object.assign(new EventEmitter(), {
    sent: [] as (string | Uint8Array | ArrayBuffer)[],
    send: vi.fn(async (data: string | Uint8Array | ArrayBuffer) => socket.sent.push(data)),
    close: vi.fn(() => socket.emit("close")),
  });
  return socket;
}

const paidLease = () => ({
  tier: "premium",
  expiresAt: new Date(Date.now() + 90_000).toISOString(),
  membershipExpiresAt: new Date(Date.now() + 300_000).toISOString(),
});

test("paid remote native viewing reserves time before capture and stops on exhaustion", async () => {
  let expire!: () => void;
  const release = vi.fn();
  const meter = {
    open: vi.fn(async (_signal: AbortSignal, expired: () => void) => {
      expire = expired;
      return { allowed: () => true, release };
    }),
  };
  const nativeLease = lease();
  const adapter = {
    open: vi.fn(async (input: Parameters<NativePreviewChannelAdapter["open"]>[0]) => ({
      ...nativeLease,
      deviceId: input.principalId,
    })),
    message: vi.fn(async () => []),
  };
  const f = await fixture(adapter, false, undefined, true, undefined, undefined, meter);
  f.host.entitlement.update(paidLease());
  const peer = createSocket();
  f.host.attach(peer);
  peer.emit(
    "message",
    JSON.stringify({
      type: "lyre.native.open",
      version: 2,
      credential: f.credential,
      target: f.target,
      targetId: "sim-1",
      grant: "view",
    }),
  );
  await vi.waitFor(() => expect(peer.sent).toHaveLength(1));
  expect(meter.open).toHaveBeenCalledOnce();
  expect(adapter.open).toHaveBeenCalledOnce();
  expire();
  expect(nativeLease.close).toHaveBeenCalled();
  expect(peer.close).toHaveBeenCalled();
  expect(release).toHaveBeenCalled();
  f.host.close();
});

test("remote native account/time denial prevents capture on a paid host while local viewing bypasses it", async () => {
  const meter = {
    open: vi.fn(async () => {
      throw new Error("PREVIEW_PAID_REQUIRED");
    }),
  };
  const nativeLease = lease();
  const adapter = {
    open: vi.fn(async (input: Parameters<NativePreviewChannelAdapter["open"]>[0]) => ({
      ...nativeLease,
      deviceId: input.principalId.replace(/^local:/, ""),
    })),
    message: vi.fn(async () => []),
  };
  const f = await fixture(adapter, false, undefined, true, undefined, undefined, meter);
  f.host.entitlement.update(paidLease());
  const input = {
    type: "lyre.native.open",
    version: 2,
    credential: f.credential,
    target: f.target,
    targetId: "sim-1",
    grant: "view",
  };
  const remote = createSocket();
  f.host.attach(remote);
  remote.emit("message", JSON.stringify(input));
  await vi.waitFor(() => expect(remote.close).toHaveBeenCalled());
  expect(adapter.open).not.toHaveBeenCalled();
  const local = createSocket();
  f.host.attachLocal(local);
  local.emit("message", JSON.stringify(input));
  await vi.waitFor(() => expect(local.sent).toHaveLength(1));
  expect(adapter.open).toHaveBeenCalledOnce();
  expect(meter.open).toHaveBeenCalledOnce();
  f.host.close();
});

test("Free is local and LAN only: relayed native viewing is refused before any time or capture", async () => {
  const meter = { open: vi.fn(async () => ({ allowed: () => true, release: vi.fn() })) };
  const adapter = {
    open: vi.fn(async (input: Parameters<NativePreviewChannelAdapter["open"]>[0]) => ({
      ...lease(),
      deviceId: input.principalId.replace(/^local:/, ""),
    })),
    message: vi.fn(async () => []),
  };
  const f = await fixture(adapter, false, undefined, true, undefined, undefined, meter);
  const input = {
    type: "lyre.native.open",
    version: 2,
    credential: f.credential,
    target: f.target,
    targetId: "sim-1",
    grant: "view",
  };
  const remote = createSocket();
  f.host.attach(remote);
  remote.emit("message", JSON.stringify(input));
  await vi.waitFor(() => expect(remote.close).toHaveBeenCalled());
  expect(adapter.open).not.toHaveBeenCalled();
  expect(meter.open).not.toHaveBeenCalled();
  const local = createSocket();
  f.host.attachLocal(local);
  local.emit("message", JSON.stringify(input));
  await vi.waitFor(() => expect(local.sent).toHaveLength(1));
  expect(adapter.open).toHaveBeenCalledOnce();
  expect(meter.open).not.toHaveBeenCalled();
  f.host.close();
});

test.each(["live", "unnegotiated", "wrong-session", "replay", "revoked", "expired-runtime"])(
  "native policy status is view-scoped, non-interactive and rejects %s misuse",
  async (mode) => {
    const nativeLease = {
      ...lease(),
      frameChunkRecordBytes: 512 * 1024,
      idleV4: true,
      idleDeadlineAt: 7_200_000,
    };
    let policy: import("@getpaseo/protocol/preview-idle").PreviewIdleSettings = {
      localMinutes: 120,
      relayMinutes: 30,
    };
    const adapterMessage = vi.fn(async () => []);
    const f = await fixture(
      {
        open: async (input) => ({
          ...nativeLease,
          deviceId: input.principalId.replace(/^local:/, ""),
        }),
        message: adapterMessage,
      },
      false,
      undefined,
      true,
      undefined,
      () => policy,
    );
    const peer = createSocket();
    f.host.attachLocal(peer);
    peer.emit(
      "message",
      JSON.stringify({
        type: "lyre.native.open",
        version: 4,
        credential: f.credential,
        target: f.target,
        targetId: "sim-1",
        grant: "view",
        ...(mode !== "unnegotiated" ? { includeIdleSettings: true } : {}),
      }),
    );
    await vi.waitFor(() => expect(peer.sent).toHaveLength(1));
    const opened = NativePreviewOpenedV4Schema.parse(JSON.parse(peer.sent[0] as string));
    expect(opened.idleSettings).toEqual(mode === "unnegotiated" ? undefined : policy);
    const request = {
      type: "lyre.native.idle-status",
      sessionId: mode === "wrong-session" ? "other" : nativeLease.sessionId,
      grantId: nativeLease.grantId,
      generation: nativeLease.generation,
      sequence: 0,
    };
    if (mode === "revoked") f.host.access.revoke(f.id);
    if (mode === "expired-runtime")
      vi.mocked(nativeLease.assertAuthorized).mockImplementation(() => {
        throw new Error("NATIVE_SESSION_STALE");
      });
    peer.emit("message", JSON.stringify(request));
    if (["unnegotiated", "wrong-session", "revoked", "expired-runtime"].includes(mode)) {
      await vi.waitFor(() => expect(peer.close).toHaveBeenCalled());
      if (mode === "revoked") {
        // Revocation retains its terminal notice, but never answers the policy query.
        expect(peer.sent).toHaveLength(2);
        expect(JSON.parse(peer.sent[1] as string)).toEqual({ type: "lyre.preview.revoked" });
      } else {
        expect(peer.sent).toHaveLength(1);
      }
      expect(peer.sent.map((raw) => JSON.parse(raw as string).type)).not.toContain(
        "lyre.native.idle-status",
      );
    } else {
      await vi.waitFor(() => expect(peer.sent).toHaveLength(2));
      expect(JSON.parse(peer.sent[1] as string)).toMatchObject({
        idleSettings: policy,
        idleDeadlineAt: 7_200_000,
      });
      policy = { localMinutes: 0, relayMinutes: 300 };
      peer.emit("message", JSON.stringify({ ...request, sequence: mode === "replay" ? 0 : 1 }));
      if (mode === "replay") await vi.waitFor(() => expect(peer.close).toHaveBeenCalled());
      else {
        await vi.waitFor(() => expect(peer.sent).toHaveLength(3));
        expect(JSON.parse(peer.sent[2] as string)).toMatchObject({ idleSettings: policy });
      }
    }
    expect(adapterMessage).not.toHaveBeenCalled();
    f.host.close();
  },
);

test("native open fails closed when no adapter is composed", async () => {
  const { host, target, credential } = await fixture();
  const peer = createSocket();
  host.attachLocal(peer);
  peer.emit(
    "message",
    JSON.stringify({
      type: "lyre.native.open",
      version: 2,
      credential,
      target,
      targetId: "sim-1",
      grant: "view",
    }),
  );
  await vi.waitFor(() => expect(peer.close).toHaveBeenCalledWith(4003, "PREVIEW_ACCESS_DENIED"));
  host.close();
});

test("native open binds the authenticated target and forwards bounded messages", async () => {
  const nativeLease = lease();
  const open = vi.fn(async (input: Parameters<NativePreviewChannelAdapter["open"]>[0]) => {
    expect(input.target).toEqual({ workspaceId: "workspace-1", scriptName: "app" });
    expect(input.targetId).toBe("sim-1");
    return { ...nativeLease, deviceId: input.principalId.replace(/^local:/, "") };
  });
  const message = vi.fn(async () => [new Uint8Array([1, 2, 3])]);
  const { host, target, credential } = await fixture({ open, message });
  const peer = createSocket();
  host.attachLocal(peer);
  peer.emit(
    "message",
    JSON.stringify({
      type: "lyre.native.open",
      version: 2,
      credential,
      target,
      targetId: "sim-1",
      grant: "view",
    }),
  );
  await vi.waitFor(() => expect(open).toHaveBeenCalledOnce());
  expect(peer.sent[0]).toContain('"type":"lyre.native.opened"');
  expect(NativePreviewOpenedSchema.parse(JSON.parse(peer.sent[0] as string)).viewport).toEqual(
    nativeLease.viewport,
  );
  peer.emit("message", new Uint8Array([9]));
  await vi.waitFor(() => expect(message).toHaveBeenCalledOnce());
  await vi.waitFor(() => expect(peer.sent).toHaveLength(2));
  expect(nativeLease.assertAuthorized).toHaveBeenCalledWith("frame");
  host.close();
  expect(nativeLease.close).toHaveBeenCalled();
});

test.each([2, 3, 4] as const)(
  "native idle fields appear only on negotiated v4 (v%s)",
  async (version) => {
    const nativeLease = {
      ...lease(),
      frameChunkRecordBytes: version >= 3 ? 512 * 1024 : 60 * 1024,
      idleV4: version === 4,
      idleDeadlineAt: 123456,
    };
    const { host, target, credential } = await fixture({
      open: async (input) => ({
        ...nativeLease,
        deviceId: input.principalId.replace(/^local:/, ""),
      }),
      message: async () => [],
    });
    const peer = createSocket();
    host.attachLocal(peer);
    peer.emit(
      "message",
      JSON.stringify({
        type: "lyre.native.open",
        version,
        credential,
        target,
        targetId: "sim-1",
        grant: "view",
      }),
    );
    await vi.waitFor(() => expect(peer.sent).toHaveLength(1));
    const opened = JSON.parse(peer.sent[0] as string);
    if (version === 4)
      expect(NativePreviewOpenedV4Schema.parse(opened).idleDeadlineAt).toBe(123456);
    else if (version === 3) {
      expect(NativePreviewOpenedV3Schema.parse(opened).version).toBe(3);
      expect(opened).not.toHaveProperty("idleDeadlineAt");
    } else {
      expect(NativePreviewOpenedSchema.parse(opened).version).toBe(2);
      expect(opened).not.toHaveProperty("idleDeadlineAt");
    }
    host.close();
  },
);

test.each([false, true])(
  "native frame records bound overhead and reject oversized records (%s)",
  async (oversized) => {
    const nativeLease = lease();
    const records: Array<string | Uint8Array> = ["{}"];
    for (
      let remaining = NATIVE_PREVIEW_MAX_FRAME_BYTES;
      remaining > 0;
      remaining -= NATIVE_PREVIEW_FRAME_CHUNK_BYTES
    ) {
      records.push(
        new Uint8Array(
          Math.min(remaining, NATIVE_PREVIEW_FRAME_CHUNK_BYTES) +
            NATIVE_PREVIEW_FRAME_CHUNK_HEADER_BYTES,
        ),
      );
    }
    if (oversized)
      records.splice(
        0,
        records.length,
        new Uint8Array(NATIVE_PREVIEW_FRAME_CHUNK_RECORD_BYTES + 1),
      );
    const { host, target, credential } = await fixture({
      open: async (input) => ({
        ...nativeLease,
        deviceId: input.principalId.replace(/^local:/, ""),
      }),
      message: async () => records,
    });
    const peer = createSocket();
    try {
      host.attachLocal(peer);
      peer.emit(
        "message",
        JSON.stringify({
          type: "lyre.native.open",
          version: 2,
          credential,
          target,
          targetId: "sim-1",
          grant: "view",
        }),
      );
      await vi.waitFor(() => expect(peer.sent).toHaveLength(1));
      peer.emit("message", new Uint8Array([9]));
      if (oversized) {
        await vi.waitFor(() =>
          expect(peer.close).toHaveBeenCalledWith(4003, "PREVIEW_ACCESS_DENIED"),
        );
        expect(peer.sent).toHaveLength(1);
      } else {
        await vi.waitFor(() => expect(peer.sent).toHaveLength(records.length + 1));
        expect(peer.close).not.toHaveBeenCalled();
      }
    } finally {
      host.close();
    }
  },
);
test("native target substitution is denied before adapter open", async () => {
  const open = vi.fn();
  const { host, target, credential } = await fixture({ open, message: async () => undefined });
  const peer = createSocket();
  host.attachLocal(peer);
  peer.emit(
    "message",
    JSON.stringify({
      type: "lyre.native.open",
      version: 2,
      credential,
      target: { ...target, scriptName: "other" },
      targetId: "sim-1",
      grant: "control",
    }),
  );
  await vi.waitFor(() => expect(peer.close).toHaveBeenCalledWith(4003, "PREVIEW_ACCESS_DENIED"));
  expect(open).not.toHaveBeenCalled();
  host.close();
});

test("pending native open is aborted when its socket closes", async () => {
  let resolveOpen!: (value: NativePreviewLease) => void;
  const open = vi.fn(() => new Promise<NativePreviewLease>((resolve) => (resolveOpen = resolve)));
  const { host, target, credential } = await fixture({ open, message: async () => undefined });
  const peer = createSocket();
  host.attachLocal(peer);
  peer.emit(
    "message",
    JSON.stringify({
      type: "lyre.native.open",
      version: 2,
      credential,
      target,
      targetId: "sim-1",
      grant: "view",
    }),
  );
  await vi.waitFor(() => expect(open).toHaveBeenCalledOnce());
  peer.close();
  const pendingLease = lease();
  resolveOpen(pendingLease);
  await vi.waitFor(() => expect(pendingLease.close).toHaveBeenCalledOnce());
  host.close();
});

test("target change aborts a pending native open", async () => {
  let resolveOpen!: (value: NativePreviewLease) => void;
  const open = vi.fn(() => new Promise<NativePreviewLease>((resolve) => (resolveOpen = resolve)));
  const { host, target, credential } = await fixture({ open, message: async () => undefined });
  const peer = createSocket();
  host.attachLocal(peer);
  peer.emit(
    "message",
    JSON.stringify({
      type: "lyre.native.open",
      version: 2,
      credential,
      target,
      targetId: "sim-1",
      grant: "view",
    }),
  );
  await vi.waitFor(() => expect(open).toHaveBeenCalledOnce());
  host.targetChanged(target);
  const pendingLease = lease();
  resolveOpen(pendingLease);
  await vi.waitFor(() => expect(pendingLease.close).toHaveBeenCalledOnce());
  host.close();
});

test("remote principal revocation aborts a pending native open", async () => {
  let resolveOpen!: (value: NativePreviewLease) => void;
  const open = vi.fn(() => new Promise<NativePreviewLease>((resolve) => (resolveOpen = resolve)));
  const { host, target } = await fixture({ open, message: async () => undefined }, true);
  const peer = createSocket();
  host.attachLocal(peer);
  peer.emit(
    "message",
    JSON.stringify({
      type: "lyre.native.open",
      version: 2,
      credential: "remote-token",
      target,
      targetId: "sim-1",
      grant: "view",
      remote: target,
    }),
  );
  await vi.waitFor(() => expect(open).toHaveBeenCalledOnce());
  host.revokeRemotePrincipal("remote-user");
  const pendingLease = lease();
  resolveOpen(pendingLease);
  await vi.waitFor(() => expect(pendingLease.close).toHaveBeenCalledOnce());
  host.close();
});

test("transport-prefixed remote native leases are allowed", async () => {
  const open = vi.fn(async (input: Parameters<NativePreviewChannelAdapter["open"]>[0]) => ({
    ...lease(),
    deviceId: input.principalId.replace(/^(?:local:|direct:)/u, ""),
  }));
  const { host, target } = await fixture({ open, message: async () => undefined }, true);
  for (const attach of ["local", "direct"] as const) {
    if (attach === "direct") host.enableDirectSessions();
    const peer = createSocket();
    (attach === "local" ? host.attachLocal.bind(host) : host.attachDirect.bind(host))(peer);
    peer.emit(
      "message",
      JSON.stringify({
        type: "lyre.native.open",
        version: 2,
        credential: "remote-token",
        target,
        targetId: "sim-1",
        grant: "view",
        remote: target,
      }),
    );
    await vi.waitFor(() => expect(open).toHaveBeenCalledTimes(attach === "local" ? 1 : 2));
    expect(peer.close).not.toHaveBeenCalled();
  }
  host.close();
});

test.each(["local", "direct"] as const)(
  "%s remote revocation aborts pending admission and discards its late lease",
  async (transport) => {
    let resolveOpen!: (value: NativePreviewLease) => void;
    const open = vi.fn(
      () =>
        new Promise<NativePreviewLease>((resolve) => {
          resolveOpen = resolve;
        }),
    );
    const { host, target } = await fixture({ open, message: async () => undefined }, true);
    const peer = createSocket();
    if (transport === "direct") {
      host.enableDirectSessions();
      host.attachDirect(peer);
    } else host.attachLocal(peer);
    peer.emit(
      "message",
      JSON.stringify({
        type: "lyre.native.open",
        version: 2,
        credential: "remote-token",
        target,
        targetId: "sim-1",
        grant: "view",
        remote: target,
      }),
    );
    await vi.waitFor(() => expect(open).toHaveBeenCalledOnce());
    host.revokeRemotePrincipal("remote-user");
    const pendingLease = { ...lease(), deviceId: "remote:remote-user" };
    resolveOpen(pendingLease);
    await vi.waitFor(() => expect(pendingLease.close).toHaveBeenCalledOnce());
    expect(
      peer.sent.some((frame) => typeof frame === "string" && frame.includes("lyre.native.opened")),
    ).toBe(false);
    expect(peer.close).toHaveBeenCalledWith(4003, "PREVIEW_ACCESS_DENIED");
    host.close();
  },
);

test.each(["local", "direct"] as const)(
  "%s remote revocation denies outgoing frames and further input",
  async (transport) => {
    let resolveMessage!: (value: readonly Uint8Array[]) => void;
    const nativeLease = { ...lease(), deviceId: "remote:remote-user" };
    const message = vi.fn(
      () =>
        new Promise<readonly Uint8Array[]>((resolve) => {
          resolveMessage = resolve;
        }),
    );
    const { host, target } = await fixture({ open: async () => nativeLease, message }, true);
    const peer = createSocket();
    if (transport === "direct") {
      host.enableDirectSessions();
      host.attachDirect(peer);
    } else host.attachLocal(peer);
    peer.emit(
      "message",
      JSON.stringify({
        type: "lyre.native.open",
        version: 2,
        credential: "remote-token",
        target,
        targetId: "sim-1",
        grant: "view",
        remote: target,
      }),
    );
    await vi.waitFor(() => expect(peer.sent).toHaveLength(1));
    peer.emit("message", new Uint8Array([1]));
    await vi.waitFor(() => expect(message).toHaveBeenCalledOnce());
    host.revokeRemotePrincipal("remote-user");
    expect(nativeLease.signal.aborted).toBe(true);
    resolveMessage([new Uint8Array([2])]);
    await Promise.resolve();
    await Promise.resolve();
    peer.emit("message", new Uint8Array([3]));
    await Promise.resolve();
    expect(peer.sent).toHaveLength(1);
    expect(message).toHaveBeenCalledOnce();
    expect(peer.close).toHaveBeenCalledWith(4003, "PREVIEW_ACCESS_REVOKED");
    host.close();
  },
);

test("inactive remote principals remain denied after transport normalization", async () => {
  const open = vi.fn();
  const { host, target } = await fixture(
    { open, message: async () => undefined },
    true,
    undefined,
    false,
  );
  const peer = createSocket();
  host.attachLocal(peer);
  peer.emit(
    "message",
    JSON.stringify({
      type: "lyre.native.open",
      version: 2,
      credential: "remote-token",
      target,
      targetId: "sim-1",
      grant: "view",
      remote: target,
    }),
  );
  await vi.waitFor(() => expect(peer.close).toHaveBeenCalledWith(4003, "PREVIEW_ACCESS_DENIED"));
  expect(open).not.toHaveBeenCalled();
  host.close();
});

test("web-only grant cannot open a native target", async () => {
  const open = vi.fn();
  const { host, target, credential } = await fixture(
    { open, message: async () => undefined },
    false,
    null,
  );
  const peer = createSocket();
  host.attachLocal(peer);
  peer.emit(
    "message",
    JSON.stringify({
      type: "lyre.native.open",
      version: 2,
      credential,
      target,
      targetId: "sim-1",
      grant: "view",
    }),
  );
  await vi.waitFor(() => expect(peer.close).toHaveBeenCalledWith(4003, "PREVIEW_ACCESS_DENIED"));
  expect(open).not.toHaveBeenCalled();
  host.close();
});

test("native-scoped grant cannot fall back to web preview", async () => {
  const { host, credential } = await fixture();
  const peer = createSocket();
  host.attachLocal(peer);
  peer.emit("message", JSON.stringify({ type: "lyre.preview.open", credential }));
  await vi.waitFor(() => expect(peer.close).toHaveBeenCalledWith(4003, "PREVIEW_ACCESS_DENIED"));
  host.close();
});

test("persisted native scope changes deny an in-flight response", async () => {
  let resolveMessage!: (value: readonly Uint8Array[]) => void;
  const nativeLease = lease();
  const message = vi.fn(
    () => new Promise<readonly Uint8Array[]>((resolve) => (resolveMessage = resolve)),
  );
  const { host, target, credential, pairings } = await fixture({
    open: vi.fn(async (input: Parameters<NativePreviewChannelAdapter["open"]>[0]) => ({
      ...nativeLease,
      deviceId: input.principalId.replace(/^local:/, ""),
    })),
    message,
  });
  const peer = createSocket();
  host.attachLocal(peer);
  peer.emit(
    "message",
    JSON.stringify({
      type: "lyre.native.open",
      version: 2,
      credential,
      target,
      targetId: "sim-1",
      grant: "view",
    }),
  );
  await vi.waitFor(() => expect(peer.sent[0]).toContain('"lyre.native.opened"'));
  peer.emit("message", new Uint8Array([1]));
  await vi.waitFor(() => expect(message).toHaveBeenCalledOnce());
  pairings.transaction((state) => {
    state.previews[0]!.nativeScope = {
      projectId: "other-project",
      targetId: "sim-1",
      grant: "control",
    };
  });
  resolveMessage([new Uint8Array([1])]);
  await vi.waitFor(() => expect(peer.close).toHaveBeenCalledWith(4003, "PREVIEW_ACCESS_DENIED"));
  host.close();
});

test("returned native binding mismatch is denied", async () => {
  const wrong = lease();
  const open = vi.fn(async (input: Parameters<NativePreviewChannelAdapter["open"]>[0]) => ({
    ...wrong,
    deviceId: input.principalId.replace(/^local:/, ""),
    targetId: "other-simulator",
  }));
  const { host, target, credential } = await fixture({ open, message: async () => undefined });
  const peer = createSocket();
  host.attachLocal(peer);
  peer.emit(
    "message",
    JSON.stringify({
      type: "lyre.native.open",
      version: 2,
      credential,
      target,
      targetId: "sim-1",
      grant: "view",
    }),
  );
  await vi.waitFor(() => expect(peer.close).toHaveBeenCalledWith(4003, "PREVIEW_ACCESS_DENIED"));
  expect(wrong.close).toHaveBeenCalledOnce();
  host.close();
});

test("synchronous message failures and concurrent input fail closed", async () => {
  const nativeLease = lease();
  const message = vi.fn(() => {
    throw new Error("secret command output");
  });
  const { host, target, credential } = await fixture({
    open: vi.fn(async (input: Parameters<NativePreviewChannelAdapter["open"]>[0]) => ({
      ...nativeLease,
      deviceId: input.principalId.replace(/^local:/, ""),
    })),
    message,
  });
  const peer = createSocket();
  host.attachLocal(peer);
  peer.emit(
    "message",
    JSON.stringify({
      type: "lyre.native.open",
      version: 2,
      credential,
      target,
      targetId: "sim-1",
      grant: "view",
    }),
  );
  await vi.waitFor(() => expect(peer.sent[0]).toContain('"lyre.native.opened"'));
  peer.emit("message", new Uint8Array([1]));
  peer.emit("message", new Uint8Array([2]));
  await vi.waitFor(() => expect(peer.close).toHaveBeenCalledWith(4003, "PREVIEW_ACCESS_DENIED"));
  expect(message).toHaveBeenCalledOnce();
  host.close();
});

test("pending media admission keeps the native PNG owner independent and canonicalizes billing identity", async () => {
  const nativeLease = lease();
  const finishers: Array<(result: string[]) => void> = [];
  const request = vi.fn(
    (_owner: unknown, _raw: unknown) =>
      new Promise<string[]>((resolve) => {
        finishers.push(resolve);
      }),
  );
  const media = {
    request,
  } as unknown as import("../../app-development/native-app-preview/media-sessions.js").NativeMediaSessions;
  const message = vi.fn(async () => [new Uint8Array([1])]);
  const { host, target, credential, id } = await fixture(
    {
      open: async (input) => ({
        ...nativeLease,
        deviceId: input.principalId.replace(/^local:/, ""),
      }),
      message,
    },
    false,
    undefined,
    true,
    () => media,
  );
  const peer = createSocket();
  host.attachLocal(peer);
  peer.emit(
    "message",
    JSON.stringify({
      type: "lyre.native.open",
      version: 2,
      credential,
      target,
      targetId: "sim-1",
      grant: "view",
    }),
  );
  await vi.waitFor(() => expect(peer.sent).toHaveLength(1));
  peer.emit("message", JSON.stringify({ type: "lyre.native.video.open" }));
  await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
  expect(request.mock.calls[0]?.[0]).toMatchObject({
    principalId: `local:${id}`,
    accountingPrincipalId: id,
  });
  peer.emit("message", new Uint8Array([9]));
  await vi.waitFor(() => expect(message).toHaveBeenCalledOnce());
  await vi.waitFor(() => expect(peer.sent).toHaveLength(2));
  expect(peer.close).not.toHaveBeenCalled();
  peer.emit("message", JSON.stringify({ type: "lyre.native.video.close" }));
  expect(request).toHaveBeenCalledOnce();
  expect(peer.close).not.toHaveBeenCalled();
  finishers[0]!([]);
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  finishers[1]!([]);
  await vi.waitFor(() => expect(peer.close).not.toHaveBeenCalled());
  host.close();
});

test.each([true, false])(
  "a video open streams only when the target offers video (%s), and revocation ends it",
  async (video) => {
    const nativeLease = {
      ...lease(),
      video,
    };
    let deliver!: Parameters<NonNullable<NativePreviewChannelAdapter["startEncodedVideo"]>>[0];
    const stop = vi.fn();
    const adapter = {
      open: vi.fn(async (input: Parameters<NativePreviewChannelAdapter["open"]>[0]) => ({
        ...nativeLease,
        deviceId: input.principalId.replace(/^local:/, ""),
      })),
      message: vi.fn(async () => []),
      startEncodedVideo: vi.fn(async (input: typeof deliver) => {
        deliver = input;
        return { stop, done: new Promise<void>(() => {}) };
      }),
    };
    const f = await fixture(adapter);
    const peer = createSocket();
    f.host.attachLocal(peer);
    peer.emit(
      "message",
      JSON.stringify({
        type: "lyre.native.open",
        version: 5,
        credential: f.credential,
        target: f.target,
        targetId: "sim-1",
        grant: "view",
      }),
    );
    await vi.waitFor(() => expect(peer.sent).toHaveLength(1));
    const opened = JSON.parse(peer.sent[0] as string);
    if (!video) {
      expect(opened).toMatchObject({ version: 2 });
      expect(opened).not.toHaveProperty("video");
      peer.emit(
        "message",
        JSON.stringify({
          type: "lyre.native.stream.start",
          sessionId: "session-1",
          grantId: "grant-1",
          generation: 1,
          stream: 1,
        }),
      );
      await new Promise((resolve) => setImmediate(resolve));
      expect(adapter.startEncodedVideo).not.toHaveBeenCalled();
      f.host.close();
      return;
    }
    expect(opened).toMatchObject({ version: 5, video: true });
    peer.emit(
      "message",
      JSON.stringify({
        type: "lyre.native.stream.start",
        sessionId: "session-1",
        grantId: "grant-1",
        generation: 1,
        stream: 1,
      }),
    );
    await vi.waitFor(() => expect(peer.sent).toHaveLength(2));
    f.host.access.revoke(f.id);
    await vi.waitFor(() => expect(peer.close).toHaveBeenCalled());
    expect(stop).toHaveBeenCalled();
    f.host.close();
  },
);

// The host hands the adapter a v2 open for every open that is not v3, so a viewer on this path
// has never held a v4 lease. Offering live video (v5) has to leave that exactly as it was.
test.each([
  [4, false],
  [4, true],
  [5, false],
  [5, true],
])("a v%i open of a real adapter carries no idle policy (video %s)", async (version, video) => {
  const owner = new AbortController();
  const adapter = createNativePreviewChannelAdapter({
    resolveAuthorizedTarget: async (input) => ({
      projectId: "project-1",
      workspaceId: "workspace-1",
      targetId: "sim-1",
      deviceId: input.principalId.replace(/^local:/, ""),
      grantId: "grant-1",
      grant: "view",
      viewport: { width: 768, height: 432 },
      leaseSignal: owner.signal,
      authorize: () => true,
      idleDeadline: () => 7_200_000,
      capture: async ({ session, request }) =>
        session.authorizeFrame({ ...request, codec: "png", bytes: new Uint8Array([1]) }),
      ...(video
        ? {
            liveVideo: true,
            startEncodedVideo: async () => ({ stop: () => {}, done: new Promise<void>(() => {}) }),
          }
        : {}),
    }),
  });
  const f = await fixture(adapter, false, undefined, true, undefined, () => ({
    localMinutes: 120,
    relayMinutes: 30,
  }));
  const peer = createSocket();
  f.host.attachLocal(peer);
  peer.emit(
    "message",
    JSON.stringify({
      type: "lyre.native.open",
      version,
      credential: f.credential,
      target: f.target,
      targetId: "sim-1",
      grant: "view",
      ...(version === 4 ? { includeIdleSettings: true } : {}),
    }),
  );
  await vi.waitFor(() => expect(peer.sent).toHaveLength(1));
  const opened = JSON.parse(peer.sent[0] as string);
  expect(opened.version).toBe(version === 5 && video ? 5 : 2);
  expect(opened).not.toHaveProperty("idleDeadlineAt");
  expect(opened).not.toHaveProperty("idleSettings");
  expect(opened).not.toHaveProperty("frameChunkRecordBytes");
  f.host.close();
});
