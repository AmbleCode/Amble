import { enrollTest, pairingTestSql } from "../../pairing/client-identity/testing.js";
import { PairingSnapshot, closeTestSnapshots } from "../../pairing/client-identity/testing.js";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { createServer, type Socket } from "node:net";
import { rm as originalrm } from "node:fs/promises";
import express from "express";
import { afterEach, expect, test, vi } from "vitest";
import { PreviewAccess } from "./access.js";
import { PrivatePreviewHost } from "./host.js";
import { createPreviewOwnerRoutes } from "./owner-routes.js";
import type { PreviewRuntime } from "./sessions.js";
import { createTempDir } from "../../../test-utils/temp-dir.js";

const cleanups: Array<() => void | Promise<unknown>> = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
});
const target = { workspaceId: "workspace", scriptName: "web" };
const denied = { type: "amble.preview.denied", code: "PREVIEW_ACCESS_DENIED" };

test("negotiated authenticated renewal extends only the lease, preserves legacy status, and cannot revive replaced or revoked access", async () => {
  const policy = { localMinutes: 120, relayMinutes: 30 } as const;
  const interaction = vi.fn(() => 7_200_000);
  const startedAt = Date.now();
  const now = vi.spyOn(Date, "now").mockReturnValue(startedAt);
  const f = await fixture({ deadline: () => 7_200_000, interaction }, () => policy);
  // Relayed preview needs a paid host (Free is local and LAN only); keep billing current at the mocked clock.
  const bill = () =>
    f.host.entitlement.update({
      tier: "premium",
      expiresAt: new Date(Date.now() + 90_000).toISOString(),
      membershipExpiresAt: new Date(Date.now() + 300_000).toISOString(),
    });
  bill();
  const lease = await f.request({ type: "amble.preview.open" });
  expect(lease).toMatchObject({ renewable: true, idleSettings: policy });
  expect(await f.request({ type: "amble.preview.status", token: lease.token })).toEqual({
    active: true,
  });
  now.mockReturnValue(startedAt + 240_000);
  bill();
  const renewed = await f.request({
    type: "amble.preview.status",
    token: lease.token,
    renewLease: true,
  });
  expect(renewed).toMatchObject({
    active: true,
    expiresAt: startedAt + 540_000,
    idleSettings: policy,
  });
  const combined = await f.request({
    type: "amble.preview.status",
    token: lease.token,
    renewLease: true,
    includeReportContext: true,
  });
  expect(combined).toMatchObject({
    active: true,
    expiresAt: startedAt + 540_000,
    idleSettings: policy,
    reportContext: { version: 1, build: { state: "unknown" } },
  });
  expect(await f.request({ type: "amble.preview.status", token: lease.token })).toEqual({
    active: true,
  });
  expect(interaction).not.toHaveBeenCalled();
  f.setRuntime({ runtimeId: "replacement", port: 12345 });
  expect(
    await f.request({ type: "amble.preview.status", token: lease.token, renewLease: true }),
  ).toEqual(denied);
  f.host.access.revoke(f.device.id);
  expect(
    await f.request({ type: "amble.preview.status", token: lease.token, renewLease: true }),
  ).toEqual(denied);
});
async function fixture(
  idle?: { deadline(): number; interaction(): number },
  idleSettings?: () => import("@amble/protocol/preview-idle").PreviewIdleSettings,
) {
  const home = await createTempDir("preview-attach-only-", { cleanup: "manual" });
  cleanups.push(() => rm(home, { recursive: true, force: true }));
  const peers = new Set<Socket>();
  const server = createServer((socket) => {
    peers.add(socket);
    socket.on("close", () => peers.delete(socket));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  cleanups.push(
    () =>
      new Promise<void>((resolve) => {
        for (const peer of peers) peer.destroy();
        server.close(() => resolve());
      }),
  );
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("fixture address");
  const initialRuntime = { runtimeId: "first", port: address.port };
  let runtime: PreviewRuntime | null = initialRuntime;
  const configured = vi.fn(async () => true);
  const launch = vi.fn(async () => {
    runtime = initialRuntime;
  });
  const host = new PrivatePreviewHost({
    pairings: new PairingSnapshot(home),
    serverId: "host",
    home,
    launch,
    resolve: () => runtime,
    isConfiguredService: configured,
    ...(idleSettings ? { idleSettings } : {}),
    ...(idle
      ? {
          idleDeadline: () => idle.deadline(),
          onInteraction: () => idle.interaction(),
        }
      : {}),
  });
  cleanups.push(() => host.close());
  host.entitlement.update({
    tier: "premium",
    expiresAt: new Date(Date.now() + 90_000).toISOString(),
    membershipExpiresAt: new Date(Date.now() + 300_000).toISOString(),
  });
  const device = enrollTest(host.access, host.access.approve("browser", target, "attach-only"));
  const closes: Array<ReturnType<typeof vi.fn>> = [];
  const request = (input: Record<string, unknown>) =>
    new Promise<Record<string, unknown>>((resolve) => {
      const socket = Object.assign(new EventEmitter(), {
        send: (value: string) => resolve(JSON.parse(value)),
        close: vi.fn(() => {
          socket.emit("close");
        }),
      });
      closes.push(socket.close);
      host.attach(socket, JSON.stringify({ credential: device.credential, ...input }));
    });
  return {
    home,
    host,
    device,
    request,
    configured,
    launch,
    closes,
    setRuntime: (value: PreviewRuntime | null) => {
      runtime = value;
    },
  };
}

test("legacy status does not touch the idle clock; authorized activity does", async () => {
  let deadline = 300_000;
  const interaction = vi.fn(() => (deadline += 60_000));
  const f = await fixture({ deadline: () => deadline, interaction });
  const lease = await f.request({ type: "amble.preview.open" });
  expect(await f.request({ type: "amble.preview.status", token: lease.token })).toEqual({
    active: true,
  });
  expect(await f.request({ type: "amble.preview.idle-status", token: lease.token })).toEqual({
    active: true,
    idleDeadlineAt: deadline,
  });
  expect(interaction).not.toHaveBeenCalled();
  expect(await f.request({ type: "amble.preview.activity", token: lease.token })).toEqual({
    active: true,
    idleDeadlineAt: 360_000,
  });
  expect(interaction).toHaveBeenCalledOnce();
  f.host.access.revoke(f.device.id);
  expect(await f.request({ type: "amble.preview.keep-running", token: lease.token })).toEqual(
    denied,
  );
  expect(interaction).toHaveBeenCalledOnce();
});

test("host-issued attach-only grant leases only the running configured target without launching", async () => {
  const f = await fixture();
  const lease = await f.request({ type: "amble.preview.open" });
  expect(lease.token).toBeTypeOf("string");
  expect(await f.request({ type: "amble.preview.status", token: lease.token })).toEqual({
    active: true,
  });
  f.setRuntime(null);
  expect(await f.request({ type: "amble.preview.open" })).toEqual(denied);
  expect(await f.request({ type: "amble.preview.status", token: lease.token })).toEqual(denied);
  f.setRuntime({ runtimeId: "replacement", port: 12345 });
  f.configured.mockResolvedValue(false);
  expect(await f.request({ type: "amble.preview.open" })).toEqual(denied);
  expect(f.launch).not.toHaveBeenCalled();
});

test("service replacement during either asynchronous admission check denies attach-only opening", async () => {
  for (const check of [1, 2]) {
    const f = await fixture();
    let calls = 0;
    f.configured.mockImplementation(async () => {
      if (++calls === check) f.setRuntime({ runtimeId: "replacement", port: 12345 });
      return true;
    });
    expect(await f.request({ type: "amble.preview.open" })).toEqual(denied);
    expect(f.launch).not.toHaveBeenCalled();
  }
});

test("forged client policy, platform, target and authority inputs cannot elevate the grant", async () => {
  const f = await fixture();
  for (const extra of [
    { launchPolicy: "start-or-attach" },
    { platform: "desktop" },
    { admin: true },
    { target },
    { remote: target },
    { credential: "unknown" },
  ])
    expect(await f.request({ type: "amble.preview.open", ...extra })).toEqual(denied);
  expect(await f.request({ type: "amble.preview.admin" })).toEqual(denied);
  expect(f.launch).not.toHaveBeenCalled();
});

test("revocation or host shutdown during either configured check cannot issue a lease", async () => {
  for (const action of ["revoke", "close"]) {
    for (const check of [1, 2]) {
      const f = await fixture();
      let calls = 0;
      f.configured.mockImplementation(async () => {
        if (++calls === check) {
          if (action === "revoke") f.host.access.revoke(f.device.id);
          else f.host.close();
        }
        return true;
      });
      expect(await f.request({ type: "amble.preview.open" })).toEqual(
        action === "revoke" && check === 2 ? { type: "amble.preview.revoked" } : denied,
      );
      expect(f.launch).not.toHaveBeenCalled();
    }
  }
});

test("expiry, target replacement, revocation and a replacement principal cannot reuse leases", async () => {
  const clock = vi.spyOn(Date, "now");
  const f = await fixture();
  const lease = await f.request({ type: "amble.preview.open" });
  const status = { type: "amble.preview.status", token: lease.token };
  clock.mockReturnValue(Number(lease.expiresAt));
  // Keep billing current so this case isolates expiration of the preview lease itself.
  f.host.entitlement.update({
    tier: "premium",
    expiresAt: new Date(Date.now() + 90_000).toISOString(),
    membershipExpiresAt: new Date(Date.now() + 300_000).toISOString(),
  });
  expect(await f.request(status)).toEqual(denied);
  clock.mockRestore();
  const second = await f.request({ type: "amble.preview.open" });
  f.host.targetChanged(target);
  expect(await f.request({ ...status, token: second.token })).toEqual(denied);
  const third = await f.request({ type: "amble.preview.open" });
  const replacement = enrollTest(
    f.host.access,
    f.host.access.approve("replacement", target, "attach-only"),
  );
  expect(
    await f.request({ ...status, token: third.token, credential: replacement.credential }),
  ).toEqual(denied);
  f.host.access.revoke(f.device.id);
  expect(await f.request({ ...status, token: third.token })).toEqual(denied);
  expect(await f.request({ type: "amble.preview.open" })).toEqual(denied);
  expect(f.launch).not.toHaveBeenCalled();
});

test("restricted hashes survive reload and fail closed with stripped or altered policy; legacy hashes stay exact", async () => {
  const f = await fixture();
  const legacy = enrollTest(f.host.access, f.host.access.approve("native", target));
  const snapshot = new PairingSnapshot(f.home).read(),
    records = snapshot.previews;
  const hash = (value: string) => createHash("sha256").update(value).digest("hex");
  expect(records[0].hash).toBe(hash(`amble.preview.attach-only.v1\0${f.device.credential}`));
  expect(records[0].hash).not.toBe(hash(f.device.credential));
  expect(records[1].hash).toBe(hash(legacy.credential));
  expect(
    new PreviewAccess(new PairingSnapshot(f.home), () => {}).authenticate(f.device.credential)
      .launchPolicy,
  ).toBe("attach-only");
  for (const policy of [undefined, "start-or-attach"]) {
    records[0].launchPolicy = policy;
    delete records[1].launchPolicy;
    pairingTestSql(f.home, "UPDATE authority SET snapshot=? WHERE id=1", JSON.stringify(snapshot));
    const reloaded = new PreviewAccess(new PairingSnapshot(f.home), () => {});
    expect(() => reloaded.authenticate(f.device.credential)).toThrow("PREVIEW_ACCESS_DENIED");
    expect(reloaded.authenticate(legacy.credential).launchPolicy).toBe("start-or-attach");
  }
});

test("attach-only relayed streams close on expiry, revocation, replacement, downgrade to Free and disposal", async () => {
  for (const action of ["expiry", "revoke", "replace", "downgrade", "dispose"]) {
    const clock = vi.spyOn(Date, "now");
    const f = await fixture();
    const lease = await f.request({ type: "amble.preview.open" });
    expect(await f.request({ type: "amble.preview.connect", token: lease.token })).toEqual({
      ready: true,
    });
    const close = f.closes.at(-1)!;
    expect(close).not.toHaveBeenCalled();
    if (action === "expiry") {
      clock.mockReturnValue(Number(lease.expiresAt));
      f.host.entitlement.update({
        tier: "premium",
        expiresAt: new Date(Date.now() + 90_000).toISOString(),
        membershipExpiresAt: new Date(Date.now() + 300_000).toISOString(),
      });
      expect(await f.request({ type: "amble.preview.status", token: lease.token })).toEqual(denied);
    } else if (action === "revoke") f.host.access.revoke(f.device.id);
    else if (action === "replace") f.host.targetChanged(target);
    else if (action === "downgrade") {
      // Free is local and LAN only: the relayed stream ends when the paid plan lapses.
      f.host.entitlement.update(null);
      expect(await f.request({ type: "amble.preview.status", token: lease.token })).not.toEqual({
        active: true,
      });
    } else f.host.close();
    await vi.waitFor(() => expect(close).toHaveBeenCalled());
    expect(f.launch).not.toHaveBeenCalled();
    clock.mockRestore();
  }
});

test("existing native grants retain cold launch behavior", async () => {
  const f = await fixture();
  const native = enrollTest(f.host.access, f.host.access.approve("native", target));
  f.setRuntime(null);
  expect(
    (await f.request({ type: "amble.preview.open", credential: native.credential })).token,
  ).toBeTypeOf("string");
  expect(f.launch).toHaveBeenCalledExactlyOnceWith(expect.any(String), target);
});

test("owner approval route persists only a validated host-issued policy behind owner authentication", async () => {
  const f = await fixture();
  const app = express();
  // Mirrors the composition root's authentication-before-parsing contract.
  app.use((req, res, next) => {
    if (req.headers.authorization !== "owner-fixture") {
      res.sendStatus(401);
      return;
    }
    next();
  });
  app.use(express.json());
  app.use(
    createPreviewOwnerRoutes({
      host: f.host,
      targets: async () => [{ ...target, title: "Web" }],
      offer: () => ({}),
    }),
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  cleanups.push(
    () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  );
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("fixture address");
  const approve = (policy: string, credential = "owner-fixture") =>
    fetch(`http://127.0.0.1:${address.port}/approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: credential },
      body: JSON.stringify({ ...target, label: "browser", launchPolicy: policy }),
    });
  expect((await approve("attach-only", f.device.credential)).status).toBe(401);
  expect((await approve("admin")).status).toBe(403);
  const response = await approve("attach-only");
  expect(response.status).toBe(200);
  const invitation = (await response.json()) as { code: string };
  const enrolled = enrollTest(f.host.access, invitation.code);
  expect(f.host.access.authenticate(enrolled.credential).launchPolicy).toBe("attach-only");
  f.setRuntime(null);
  expect(await f.request({ type: "amble.preview.open", credential: enrolled.credential })).toEqual(
    denied,
  );
  expect(f.launch).not.toHaveBeenCalled();
});

const rm: typeof originalrm = (...args) => {
  closeTestSnapshots();
  return originalrm(...args);
};
