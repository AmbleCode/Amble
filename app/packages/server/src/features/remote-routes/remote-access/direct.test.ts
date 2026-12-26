import { enrollTest } from "../../pairing/client-identity/testing.js";
import {
  PairingSnapshot,
  closeTestSnapshots,
  seedLegacyDeveloper,
} from "../../pairing/client-identity/testing.js";
import { rmSync as originalrmSync } from "node:fs";
import path from "node:path";
import express from "express";
import { request as httpRequest } from "node:http";
import { NearbyOwnerPairing } from "./nearby-pairing.js";
import { afterEach, expect, test, vi } from "vitest";
import { DirectPairingRequests } from "./direct-requests.js";
import { createRemoteOwnerRoutes } from "./index.js";
import { RemoteAccess } from "./access.js";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import {
  authenticateDirectOwner,
  createDirectPairingRoutes,
  requireDirectOwner,
} from "./direct.js";
import { createTempDirSync } from "../../../test-utils/temp-dir.js";

const cleanups: Array<() => void | Promise<void>> = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const cleanup of cleanups.splice(0)) await cleanup();
});
async function setup() {
  const home = createTempDirSync("amble-direct-", { cleanup: "manual" });
  const directStore = new PairingSnapshot(home);
  const access = new RemoteAccess(directStore, () => {});
  const app = express();
  const requests = new DirectPairingRequests();
  const prepareNearby = vi.fn();
  app.use(
    "/owner",
    createRemoteOwnerRoutes(
      access,
      () => ({
        serverId: "host",
        daemonPublicKeyB64: "public",
        relayEndpoint: "relay.test:443",
        relayUseTls: true,
      }),
      undefined,
      () => requests.take(access),
      { state: () => ({}), save: async () => ({}), pin: () => ({}), prepareNearby },
      () => requests.takeNotices(),
    ),
  );
  app.use(
    "/pair",
    createDirectPairingRoutes(() => access, "host", requests),
  );
  app.get(
    "/private",
    requireDirectOwner(() => access),
    (_req, res) => res.json({ ok: true }),
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address() as { port: number };
  cleanups.push(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(home, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${address.port}`;
  const pair = (code?: string) =>
    fetch(`${base}/pair`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
  return { access, pair, base, requests, prepareNearby, app, home, directStore };
}

test("plaintext TCP pairing cannot redeem even a valid host code", async () => {
  const { access, pair } = await setup();
  const invitation = access.approve({ permissions: [...OWNER_PERMISSIONS] });
  const response = await pair(invitation.code);
  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({ code: "OWNER_REPAIR_REQUIRED" });
  expect(access.list()).toHaveLength(0);
  expect(enrollTest(access, invitation.code).credential).toEqual(expect.any(String));
});
test("raw loopback HTTP cannot use a saved owner credential", async () => {
  const { access, base } = await setup();
  const { credential } = enrollTest(
    access,
    access.approve({ permissions: [...OWNER_PERMISSIONS] }).code,
  );
  const response = await fetch(`${base}/private`, {
    headers: { Authorization: `Bearer ${credential}` },
  });
  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({ code: "OWNER_REPAIR_REQUIRED" });
  expect(authenticateDirectOwner(access, credential).permissions).toEqual(OWNER_PERMISSIONS);
});

test("short-code guesses have a host-wide limit", async () => {
  const { pair } = await setup();
  for (let i = 0; i < 5; i++) expect((await pair("000000")).status).toBe(403);
  expect((await pair("000000")).status).toBe(429);
});

test("relay enrollment cannot bypass the shared short-code guessing limit", async () => {
  const { access } = await setup();
  for (let i = 0; i < 5; i++)
    expect(() => enrollTest(access, "000000")).toThrow("OWNER_INVITATION_DENIED");
  expect(() => enrollTest(access, "000000")).toThrow("OWNER_PAIRING_RATE_LIMITED");
});

test("a stored Developer credential (now a Viewer) cannot become direct HTTP owner access", async () => {
  const { access, directStore } = await setup();
  const { credential } = seedLegacyDeveloper(directStore, { projectIds: ["project"] });
  expect(() => authenticateDirectOwner(access, credential)).toThrow("OWNER_CREDENTIAL_DENIED");
});

test("public prompt requests reveal no code and never enroll or grant access", async () => {
  const { base, requests, access } = await setup();
  const response = await fetch(`${base}/pair/request`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  expect(response.status).toBe(202);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({ requested: true });
  expect(access.list()).toEqual([]);
  const codes = requests.take(access);
  expect(codes).toHaveLength(1);
  expect(codes[0].code).toMatch(/^\d{6}$/);
  expect(access.list()).toEqual([]);
  expect(requests.take(access)).toEqual([]);
  const denied = await fetch(`${base}/owner/direct-requests`, { method: "POST" });
  expect(denied.status).toBe(403);
  expect(await denied.json()).toEqual({ code: "PREVIEW_LOCAL_OWNER_REQUIRED" });
  const owner = enrollTest(access, codes[0].code);
  requests.request();
  const pairedTcp = await fetch(`${base}/owner/direct-requests`, {
    method: "POST",
    headers: { Authorization: `Bearer ${owner.credential}` },
  });
  expect(pairedTcp.status).toBe(403);
  expect(requests.take(access)).toHaveLength(1);
});

test("cross-site and form prompt requests are denied before queueing", async () => {
  const { base, requests, access } = await setup();
  expect(
    (
      await fetch(`${base}/pair/request`, {
        method: "POST",
        headers: { Origin: "https://attacker.test", "Content-Type": "application/json" },
        body: "{}",
      })
    ).status,
  ).toBe(403);
  expect(
    (await fetch(`${base}/pair/request`, { method: "POST", body: "request=true" })).status,
  ).toBe(403);
  expect(requests.take(access)).toEqual([]);
});

test("prompt floods share a bounded host-wide budget and expired requests never create invitations", async () => {
  const { base, requests, access } = await setup();
  for (let i = 0; i < 3; i++) {
    expect(
      (
        await fetch(`${base}/pair/request`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        })
      ).status,
    ).toBe(202);
  }
  expect(
    (
      await fetch(`${base}/pair/request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      })
    ).status,
  ).toBe(429);
  const approve = vi.spyOn(access, "approve");
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + 60_001);
  expect(requests.take(access)).toEqual([]);
  expect(approve).not.toHaveBeenCalled();
  requests.request();
  expect(requests.take(access)).toHaveLength(1);
  expect(approve).toHaveBeenCalledTimes(1);
});

const rmSync: typeof originalrmSync = (...args) => {
  closeTestSnapshots();
  return originalrmSync(...args);
};

test("Nearby code issuance is local IPC only, including for already paired TCP owners", async () => {
  const { access, base, prepareNearby } = await setup();
  const { credential } = enrollTest(
    access,
    access.approve({ permissions: [...OWNER_PERMISSIONS] }).code,
  );
  for (const headers of [{}, { Authorization: `Bearer ${credential}` }])
    for (const route of ["nearby-code", "nearby-state"]) {
      const response = await fetch(`${base}/owner/${route}`, { method: "POST", headers });
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ code: "OWNER_LOCAL_APPROVAL_REQUIRED" });
    }
  expect(prepareNearby).not.toHaveBeenCalled();
});

test("notification-only drain denies unpaired and paired TCP callers without consuming the queue", async () => {
  const { access, base, requests } = await setup();
  const owner = enrollTest(access, access.approve({ permissions: [...OWNER_PERMISSIONS] }).code);
  requests.request();
  for (const headers of [{}, { Authorization: `Bearer ${owner.credential}` }]) {
    const response = await fetch(`${base}/owner/direct-notices`, { method: "POST", headers });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ code: "PREVIEW_LOCAL_OWNER_REQUIRED" });
  }
  const approve = vi.spyOn(access, "approve");
  const notices = requests.takeNotices();
  expect(notices).toHaveLength(1);
  expect(Object.keys(notices[0]).sort()).toEqual(["expiresAt", "id"]);
  expect(approve).not.toHaveBeenCalled();
  expect(requests.takeNotices()).toEqual([]);
});
test("local notice drain plus Nearby preparation issues exactly one displayed invitation", async () => {
  const { access, app, home, requests, prepareNearby } = await setup();
  const nearby = new NearbyOwnerPairing(access);
  const pin = {
    kind: "amble-owner-lan-v1" as const,
    serverId: "host",
    daemonPublicKeyB64: "A".repeat(43) + "=",
    endpoint: { address: "192.168.1.20", port: 6792 },
  };
  prepareNearby.mockImplementation(() => nearby.prepare(pin));
  const socketPath =
    process.platform === "win32"
      ? `\\\\.\\pipe\\amble-notices-${Date.now()}`
      : path.join(home, "owner.sock");
  const server = app.listen(socketPath);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const post = (route: string) =>
    new Promise<{ status: number; body: Record<string, unknown> }>((resolve, reject) => {
      const req = httpRequest({ socketPath, path: `/owner/${route}`, method: "POST" }, (res) => {
        let body = "";
        res.on("data", (chunk) => {
          body += chunk;
        });
        res.on("end", () => resolve({ status: res.statusCode!, body: JSON.parse(body) }));
      });
      req.on("error", reject);
      req.end();
    });
  try {
    const approve = vi.spyOn(access, "approve");
    requests.request();
    const notice = await post("direct-notices");
    expect(notice.status).toBe(200);
    expect(notice.body.requests).toHaveLength(1);
    expect(approve).not.toHaveBeenCalled();
    const prepared = await post("nearby-code");
    expect(prepared.status).toBe(200);
    expect(prepared.body.code).toMatch(/^\d{6}$/);
    expect(approve).toHaveBeenCalledTimes(1);
    expect(access.list()).toEqual([]);
    expect((await post("direct-notices")).body).toEqual({ requests: [] });
    expect(approve).toHaveBeenCalledTimes(1);
  } finally {
    nearby.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
