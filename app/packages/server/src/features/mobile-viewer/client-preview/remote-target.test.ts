import { enrollTest } from "../../pairing/client-identity/testing.js";
import { PairingSnapshot, closeTestSnapshots } from "../../pairing/client-identity/testing.js";
import { EventEmitter } from "node:events";
import { createServer, type Socket } from "node:net";
import { mkdtemp, rm as originalrm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { PrivatePreviewHost } from "./host.js";
import { createRemoteAccessTime } from "../../remote-routes/remote-access-time/index.js";
import { probeRemoteAccessTimeDeployment } from "../../../integrations/supabase/index.js";

const cleanup: Array<() => Promise<unknown> | void> = [];
afterEach(async () => {
  for (const close of cleanup.splice(0).toReversed()) await close();
});
const target = { workspaceId: "workspace", scriptName: "web" };

test.each(["missing", "offline", "timeout", "429", "5xx"])(
  "%s time backend does not affect an authorized paid remote preview and still denies forged credentials and revocation",
  async (failure) => {
    const deployment = await probeRemoteAccessTimeDeployment({
      account: { projectUrl: "https://abcdefghijklmnopqrst.supabase.co", publishableKey: "public" },
      fetch: async () => {
        if (failure === "offline") throw new TypeError("network failure");
        if (failure === "timeout") throw new DOMException("aborted", "AbortError");
        if (failure === "429") return new Response("unavailable", { status: 429 });
        if (failure === "5xx") return new Response("unavailable", { status: 503 });
        return Response.json(
          {
            code: "PGRST202",
            message:
              "Could not find the function public.lyre_remote_access_policy without parameters in the schema cache",
          },
          { status: 404 },
        );
      },
    });
    const request = vi.fn();
    const meter = createRemoteAccessTime(deployment, {
      client: { request },
      identity: () => null,
    });
    const f = await fixture(meter);
    const open = { type: "lyre.preview.open", credential: "remote-credential", remote: target };
    const lease = await f.request(open);
    expect(lease.token).toBeTypeOf("string");
    expect(request).not.toHaveBeenCalled();
    expect(await f.request({ ...open, credential: "forged" })).toEqual(denial);
    f.revoke();
    expect(await f.request({ ...open, type: "lyre.preview.status", token: lease.token })).toEqual(
      denial,
    );
    expect(await f.request(open)).toEqual(denial);
  },
);
test("paid remote preview admits approved access; caller plan fields cannot bypass authorization", async () => {
  const f = await fixture();
  const open = { type: "lyre.preview.open", credential: "remote-credential", remote: target };
  expect((await f.request(open)).token).toBeTypeOf("string");
  expect(await f.request({ ...open, credential: "forged" })).toEqual(denial);
  expect(await f.request({ ...open, remote: { ...target, workspaceId: "other" } })).toEqual(denial);
  expect(f.launch).not.toHaveBeenCalled();
  expect(await f.request({ ...open, tier: "premium", local: true })).toEqual({
    type: "lyre.preview.denied",
    code: "PREVIEW_ACCESS_DENIED",
  });
});
test("Free is local and LAN only: relayed preview is refused whatever the caller claims", async () => {
  const f = await fixture();
  f.host.entitlement.update(null);
  const open = { type: "lyre.preview.open", credential: "remote-credential", remote: target };
  const paidRequired = { type: "lyre.preview.denied", code: "PREVIEW_PAID_REQUIRED" };
  expect(await f.request(open)).toEqual(paidRequired);
  // Caller plan fields are not part of the request and never widen access.
  expect(await f.request({ ...open, tier: "premium", paid: true })).toEqual(denial);
  // Credentials are still checked first: a forged one never learns the plan.
  expect(await f.request({ ...open, credential: "forged" })).toEqual(denial);
  expect(f.launch).not.toHaveBeenCalled();
  // The same credential is admitted on local IPC.
  expect((await f.request(open, true)).token).toBeTypeOf("string");
});
test("downgrade ends a relayed preview while device revocation still retires the lease", async () => {
  const f = await fixture();
  const open = { type: "lyre.preview.open", credential: "remote-credential", remote: target };
  const lease = await f.request(open);
  expect(typeof lease.token).toBe("string");
  const status = {
    type: "lyre.preview.status",
    credential: "remote-credential",
    remote: target,
    token: lease.token,
  };
  expect(await f.request(status)).toEqual({ active: true });
  f.host.entitlement.update(null);
  expect(await f.request(status)).not.toEqual({ active: true });
  expect(await f.request(open)).toEqual({
    type: "lyre.preview.denied",
    code: "PREVIEW_PAID_REQUIRED",
  });
  f.host.entitlement.update({
    tier: "premium",
    expiresAt: new Date(Date.now() + 90_000).toISOString(),
    membershipExpiresAt: new Date(Date.now() + 300_000).toISOString(),
  });
  expect(typeof (await f.request(open)).token).toBe("string");
  f.revoke();
  expect(await f.request({ ...open, type: "lyre.preview.status", token: lease.token })).toEqual(
    denial,
  );
  expect(await f.request(open)).toEqual(denial);
});
async function fixture(
  remoteAccessTime?: ConstructorParameters<typeof PrivatePreviewHost>[0]["remoteAccessTime"],
) {
  const home = await mkdtemp(path.join(tmpdir(), "preview-target-"));
  cleanup.push(() => rm(home, { recursive: true, force: true }));
  const peers = new Set<Socket>();
  const server = createServer((socket) => {
    peers.add(socket);
    socket.on("close", () => peers.delete(socket));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  cleanup.push(
    () =>
      new Promise<void>((resolve) => {
        for (const socket of peers) socket.destroy();
        server.close(() => resolve());
      }),
  );
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("fixture");
  let configured = true,
    active = true;
  const launch = vi.fn(async () => {});
  const recordDiagnostic = vi.fn();
  const admitExternal = vi.fn(() => false);
  const host = new PrivatePreviewHost({
    remoteAccessTime,
    pairings: new PairingSnapshot(home),
    serverId: "host",
    home,
    launch,
    resolve: () => ({ port: address.port, runtimeId: "current-terminal" }),
    isConfiguredService: async (candidate) =>
      configured && ["web", "other-web"].includes(candidate.scriptName),
    recordDiagnostic,
    admitExternal,
    remote: {
      authenticate: async (credential, candidate) => {
        if (
          !active ||
          credential !== "remote-credential" ||
          candidate.workspaceId !== target.workspaceId
        )
          throw new Error("PREVIEW_ACCESS_DENIED");
        return "principal";
      },
      isActive: () => active,
    },
  });
  cleanup.push(() => host.close());
  host.entitlement.update({
    tier: "premium",
    expiresAt: new Date(Date.now() + 90_000).toISOString(),
    membershipExpiresAt: new Date(Date.now() + 300_000).toISOString(),
  });
  const closes: Array<ReturnType<typeof vi.fn>> = [];
  function request(
    input: unknown,
    local = false,
    rtcBinding?: { principalId: string; target: typeof target; attestedRoute?: "lan" },
  ): Promise<Record<string, unknown>> {
    let resolve: (value: unknown) => void = () => {};
    const socket = Object.assign(new EventEmitter(), {
      send: (data: string) => {
        resolve(JSON.parse(data));
      },
      close: vi.fn(() => socket.emit("close")),
    });
    closes.push(socket.close);
    if (rtcBinding) {
      host.attachRtcBound(socket, rtcBinding);
    } else if (local) {
      host.attachLocal(socket);
    } else host.attach(socket);
    return identityWireRequest(
      (value) =>
        new Promise((done) => {
          resolve = done;
          socket.emit("message", JSON.stringify(value));
        }),
      input,
    ) as Promise<Record<string, unknown>>;
  }
  return {
    host,
    launch,
    recordDiagnostic,
    admitExternal,
    request,
    closes,
    setConfigured: (value: boolean) => {
      configured = value;
    },
    revoke: () => {
      active = false;
      host.revokeRemotePrincipal("principal");
    },
  };
}
const open = { type: "lyre.preview.open", credential: "remote-credential", remote: target };
const denial = { type: "lyre.preview.denied", code: "PREVIEW_ACCESS_DENIED" };

test("Free relayed viewing is metered as a preview and refused without budget; local and bound LAN viewing bypass it", async () => {
  const meter = {
    open: vi.fn(async () => {
      throw new Error("PREVIEW_PAID_REQUIRED");
    }),
  };
  const f = await fixture(meter);
  f.host.entitlement.update(null);
  expect(await f.request(open)).toEqual({
    type: "lyre.preview.denied",
    code: "PREVIEW_PAID_REQUIRED",
  });
  expect((await f.request(open, true)).token).toBeTypeOf("string");
  expect(
    (await f.request(open, false, { principalId: "principal", target, attestedRoute: "lan" }))
      .token,
  ).toBeTypeOf("string");
  // Only the relayed request asked the account for time, and it named the preview surface.
  expect(meter.open).toHaveBeenCalledOnce();
  expect(meter.open).toHaveBeenCalledWith(
    expect.any(AbortSignal),
    expect.any(Function),
    expect.any(Function),
    "preview",
  );
  expect(f.launch).not.toHaveBeenCalled();
});

test("a paid host's relayed viewing still requires its account budget", async () => {
  const meter = {
    open: vi.fn(async () => {
      throw new Error("PREVIEW_PAID_REQUIRED");
    }),
  };
  const f = await fixture(meter);
  expect(await f.request(open)).toEqual({
    type: "lyre.preview.denied",
    code: "PREVIEW_PAID_REQUIRED",
  });
  expect(meter.open).toHaveBeenCalledOnce();
  expect((await f.request(open, true)).token).toBeTypeOf("string");
  expect(meter.open).toHaveBeenCalledOnce();
});

test("time exhaustion revokes the existing web lease and ignores later status or renewal", async () => {
  let expired!: () => void;
  let live = true;
  const release = vi.fn();
  const meter = {
    open: vi.fn(async (signal: AbortSignal, onExpired: () => void) => {
      expired = onExpired;
      signal.addEventListener("abort", release, { once: true });
      return { allowed: () => live, release };
    }),
  };
  const f = await fixture(meter);
  const lease = await f.request(open);
  expect(lease.token).toBeTypeOf("string");
  live = false;
  expired();
  expect(release).toHaveBeenCalledOnce();
  expect(await f.request({ ...open, type: "lyre.preview.status", token: lease.token })).toEqual({
    type: "lyre.preview.denied",
    code: "PREVIEW_PAID_REQUIRED",
  });
});

test("Free local IPC preview preserves authority, survives downgrade, and cannot lend its lease to relay", async () => {
  const f = await fixture();
  f.host.entitlement.update(null);
  const lease = await f.request(open, true);
  expect(lease.token).toBeTypeOf("string");
  expect(await f.request({ ...open, credential: "forged" }, true)).toEqual(denial);
  expect(await f.request({ ...open, remote: { ...target, workspaceId: "other" } }, true)).toEqual(
    denial,
  );
  const status = { ...open, type: "lyre.preview.status", token: lease.token };
  expect(await f.request(status, true)).toEqual({ active: true });
  f.host.entitlement.update(null);
  expect(await f.request(status, true)).toEqual({ active: true });
  // A Free host may relay previews, but the relay still cannot read the local lease.
  expect(await f.request(status)).toEqual(denial);
  f.host.entitlement.update({
    tier: "premium",
    expiresAt: new Date(Date.now() + 90000).toISOString(),
    membershipExpiresAt: new Date(Date.now() + 300000).toISOString(),
  });
  expect(await f.request(status)).toEqual(denial);
  f.revoke();
  expect(await f.request(status, true)).toEqual(denial);
});

test("RTC project preview on a Free host is admitted only on a LAN route for its bound owner and target", async () => {
  const f = await fixture();
  f.host.entitlement.update(null);
  // A route that is not local IPC, loopback or LAN needs a paid plan.
  expect(await f.request(open, false, { principalId: "principal", target })).toEqual({
    type: "lyre.preview.denied",
    code: "PREVIEW_PAID_REQUIRED",
  });
  const binding = { principalId: "principal", target, attestedRoute: "lan" as const };
  const lease = await f.request(open, false, binding);
  expect(lease.token).toBeTypeOf("string");
  expect(f.admitExternal).not.toHaveBeenCalled();
  expect(
    await f.request({ ...open, remote: { ...target, scriptName: "other-web" } }, false, binding),
  ).toEqual(denial);
  expect(await f.request(open, false, { ...binding, principalId: "other" })).toEqual(denial);
  expect(
    await f.request({ type: "lyre.preview.open", credential: "remote-credential" }, false, binding),
  ).toEqual(denial);
  expect(
    await f.request({ type: "lyre.preview.open", credential: "viewer-credential" }, false, binding),
  ).toEqual(denial);
  const status = { ...open, type: "lyre.preview.status", token: lease.token };
  expect(await f.request(status, false, binding)).toEqual({ active: true });
  expect(f.admitExternal).not.toHaveBeenCalled();
  f.revoke();
  expect(await f.request(status, false, binding)).toEqual(denial);
});

test("keeps control responses available until client receipt, with an abandonment deadline", async () => {
  const f = await fixture();
  vi.useFakeTimers();
  try {
    const enrolled = await f.request({
      type: "lyre.preview.enroll",
      code: f.host.access.approve("delivery test", target),
    });
    expect(enrolled.credential).toEqual(expect.any(String));
    await Promise.resolve();
    expect(f.closes[0]).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(29999);
    expect(f.closes[0]).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(f.closes[0]).toHaveBeenCalledWith(1000);
  } finally {
    vi.useRealTimers();
  }
});

test("lease status authenticates exact principal and target without launch or renewal", async () => {
  const f = await fixture();
  const app = enrollTest(f.host.access, f.host.access.approve("app", target));
  const other = enrollTest(f.host.access, f.host.access.approve("other", target));
  const lease = await f.request({ type: "lyre.preview.open", credential: app.credential });
  const status = { type: "lyre.preview.status", credential: app.credential, token: lease.token };
  expect(await f.request(status)).toEqual({ active: true });
  expect(await f.request({ ...status, credential: other.credential })).toEqual(denial);
  expect(await f.request({ ...status, credential: "unpaired" })).toEqual(denial);
  expect(await f.request({ ...status, token: "wrong" })).toEqual(denial);
  expect(await f.request({ ...status, remote: target })).toEqual(denial);
  expect(await f.request({ ...status, port: 80 })).toEqual(denial);
  const remote = await f.request(open);
  const remoteStatus = {
    ...status,
    credential: open.credential,
    token: remote.token,
    remote: target,
  };
  expect(await f.request(remoteStatus)).toEqual({ active: true });
  f.setConfigured(false);
  expect(await f.request(remoteStatus)).toEqual(denial);
  f.setConfigured(true);
  expect(
    await f.request({ ...remoteStatus, remote: { ...target, scriptName: "other-web" } }),
  ).toEqual(denial);
  expect(
    await f.request({ ...remoteStatus, remote: { ...target, workspaceId: "foreign" } }),
  ).toEqual(denial);
  f.revoke();
  expect(await f.request(remoteStatus)).toEqual(denial);
  f.host.access.revoke(app.id);
  expect(await f.request(status)).toEqual(denial);
  expect(f.launch).not.toHaveBeenCalled();
});

test("lease status denies original expiry after repeated successful checks", async () => {
  const now = vi.spyOn(Date, "now");
  try {
    const f = await fixture();
    const lease = await f.request(open);
    const status = {
      type: "lyre.preview.status",
      credential: open.credential,
      remote: target,
      token: lease.token,
    };
    now.mockReturnValue(Number(lease.expiresAt) - 1);
    f.host.entitlement.update({
      tier: "premium",
      expiresAt: new Date(Date.now() + 90_000).toISOString(),
      membershipExpiresAt: new Date(Date.now() + 300_000).toISOString(),
    });
    expect(await f.request(status)).toEqual({ active: true });
    expect(await f.request(status)).toEqual({ active: true });
    now.mockReturnValue(Number(lease.expiresAt));
    expect(await f.request(status)).toEqual(denial);
    expect(f.launch).not.toHaveBeenCalled();
  } finally {
    now.mockRestore();
  }
});

test("remote principal revocation closes its admitted stream and invalidates its lease", async () => {
  const f = await fixture();
  const lease = await f.request(open);
  expect(
    await f.request({
      type: "lyre.preview.connect",
      credential: open.credential,
      token: lease.token,
      remote: target,
    }),
  ).toEqual({ ready: true });
  const close = f.closes.at(-1)!;
  expect(close).not.toHaveBeenCalled();
  f.revoke();
  await vi.waitFor(() => expect(close).toHaveBeenCalled());
  expect(
    await f.request({
      type: "lyre.preview.connect",
      credential: open.credential,
      token: lease.token,
      remote: target,
    }),
  ).toEqual(denial);
});

test("remote leases bind the authenticated principal and exact target, with no arbitrary port", async () => {
  const f = await fixture();
  const lease = await f.request(open);
  expect(lease.token).toBeTypeOf("string");
  expect(f.launch).not.toHaveBeenCalled();
  expect(await f.request({ ...open, remote: { ...target, port: 4000 } })).toEqual(denial);
  expect(await f.request({ ...open, remote: { ...target, workspaceId: "other" } })).toEqual(denial);
  expect(
    await f.request({
      type: "lyre.preview.connect",
      credential: open.credential,
      token: lease.token,
      remote: { ...target, scriptName: "other-web" },
    }),
  ).toEqual(denial);
  f.revoke();
  expect(
    await f.request({
      type: "lyre.preview.connect",
      credential: open.credential,
      token: lease.token,
      remote: target,
    }),
  ).toEqual(denial);
});

test("app-only credentials cannot select remote authority or override their target", async () => {
  const f = await fixture();
  const app = enrollTest(f.host.access, f.host.access.approve("app", target));
  expect(await f.request({ ...open, credential: app.credential })).toEqual(denial);
  expect(await f.request({ type: "lyre.preview.open", credential: open.credential })).toEqual(
    denial,
  );
  expect(
    await f.request({
      type: "lyre.preview.open",
      credential: app.credential,
      target: { workspaceId: "other", scriptName: "web" },
    }),
  ).toEqual(denial);
});

test("changed service definitions deny existing app grants and remote launch before execution", async () => {
  const f = await fixture();
  const app = enrollTest(f.host.access, f.host.access.approve("app", target));
  f.setConfigured(false);
  expect(await f.request({ type: "lyre.preview.open", credential: app.credential })).toEqual(
    denial,
  );
  expect(await f.request(open)).toEqual(denial);
  expect(f.launch).not.toHaveBeenCalled();
});

test("authenticated diagnostics are project scoped and cannot carry raw page text", async () => {
  const f = await fixture();
  const entry = {
    occurredAt: Date.now(),
    source: "generated-app",
    level: "error",
    code: "GENERATED_APP_CONSOLE_ERROR",
    line: 17,
    messageLength: 24,
    fingerprint: "b".repeat(64),
  };
  expect(
    await f.request({
      type: "lyre.preview.diagnostics",
      credential: open.credential,
      remote: target,
      entries: [entry],
    }),
  ).toEqual({ accepted: 1 });
  expect(f.recordDiagnostic).toHaveBeenCalledWith({
    target,
    deviceKind: "remote-developer",
    entry,
  });

  expect(
    await f.request({
      type: "lyre.preview.diagnostics",
      credential: "wrong",
      remote: target,
      entries: [entry],
    }),
  ).toEqual(denial);
  expect(
    await f.request({
      type: "lyre.preview.diagnostics",
      credential: open.credential,
      remote: { ...target, workspaceId: "foreign" },
      entries: [entry],
    }),
  ).toEqual(denial);
  expect(
    await f.request({
      type: "lyre.preview.diagnostics",
      credential: open.credential,
      remote: target,
      entries: [{ ...entry, message: "token=must-not-cross" }],
    }),
  ).toEqual(denial);
  expect(f.recordDiagnostic).toHaveBeenCalledTimes(1);
});

test("authenticated diagnostic logging is rate limited per paired principal", async () => {
  const f = await fixture();
  const entry = {
    occurredAt: Date.now(),
    source: "amble-mobile",
    level: "error",
    code: "PREVIEW_MOBILE_STREAM_FAILED",
  };
  const request = {
    type: "lyre.preview.diagnostics",
    credential: open.credential,
    remote: target,
    entries: Array.from({ length: 16 }, () => entry),
  };
  for (let index = 0; index < 8; index++)
    expect(await f.request(request)).toEqual({ accepted: 16 });
  expect(await f.request(request)).toEqual(denial);
  expect(f.recordDiagnostic).toHaveBeenCalledTimes(128);
});

test("paid tiers open an authorized remote live preview and unmetered Free does not", async () => {
  const f = await fixture();
  for (const tier of ["premium", "business", "ai"] as const) {
    f.host.entitlement.update({
      tier,
      expiresAt: new Date(Date.now() + 90_000).toISOString(),
      membershipExpiresAt: new Date(Date.now() + 300_000).toISOString(),
    });
    expect(typeof (await f.request(open)).token).toBe("string");
  }
  f.host.entitlement.update(null);
  expect(await f.request(open)).toEqual({
    type: "lyre.preview.denied",
    code: "PREVIEW_PAID_REQUIRED",
  });
});

test("an unverifiable tier gets the Free baseline without gaining paid access or project authority", async () => {
  const f = await fixture();
  f.host.entitlement.update({
    tier: "gold",
    expiresAt: new Date(Date.now() + 90_000).toISOString(),
    membershipExpiresAt: new Date(Date.now() + 300_000).toISOString(),
  });
  expect(f.host.entitlement.tier()).toBe("free");
  expect(f.host.entitlement.allows()).toBe(false);
  expect(f.host.entitlement.currentLease()).toBeNull();
  expect(f.host.entitlement.limits().relayLivePreview).toBe(true);
  // Without an active remote-access-time meter (signed-out/legacy), Free remote preview fails closed.
  expect(await f.request(open)).toEqual({
    type: "lyre.preview.denied",
    code: "PREVIEW_PAID_REQUIRED",
  });
  expect(await f.request({ ...open, credential: "forged" })).toEqual(denial);
  expect(typeof (await f.request(open, true)).token).toBe("string");
  expect(f.launch).not.toHaveBeenCalled();
});
import { identityWireRequest } from "../../pairing/client-identity/testing.js";

const rm: typeof originalrm = (...args) => {
  closeTestSnapshots();
  return originalrm(...args);
};
