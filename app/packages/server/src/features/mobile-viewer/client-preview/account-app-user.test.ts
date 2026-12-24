import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  createSigningIdentity,
  identityAuthorityDigest,
  signClientIdentity,
} from "@amble/relay/e2ee";
import { afterEach, expect, test, vi } from "vitest";
import {
  AccountAccessStore,
  createAppUserAdmission,
  type AccountSessionVerifier,
  type AppUserAdmission,
} from "../../pairing/account-access/index.js";
import {
  closeTestSnapshots,
  enrollTest,
  pairingTestSql,
  PairingSnapshot,
} from "../../pairing/client-identity/testing.js";
import { PreviewAccess } from "./access.js";
import type { PreviewSocket } from "./channel.js";
import { PrivatePreviewHost } from "./host.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const TOKEN = "account-token-abcdefghijklmnopqrstuvwxyz";
const OWNER_ID = "10fbfcd2-6ca8-4c2a-911d-75ecb191897c";
const USER_ID = "7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
const OTHER_ID = "9b2f0c6a-1f3d-4a2e-8f7c-2b1d4e5a6c7b";
const SESSION_ID = "00000000-0000-4000-8000-000000000001";
const TARGET = { workspaceId: "workspace-a", scriptName: "web" };
const DENIAL = { type: "amble.preview.denied", code: "PREVIEW_ACCESS_DENIED" };
const homes: string[] = [];
const hosts: PrivatePreviewHost[] = [];

afterEach(() => {
  for (const host of hosts.splice(0)) host.close();
  closeTestSnapshots();
  for (const home of homes.splice(0)) removeTempDirSync(home);
});

interface Setup {
  home: string;
  host: PrivatePreviewHost;
  store: AccountAccessStore;
  appId: string;
  current: { accountId: string };
  targets: { value: Array<{ workspaceId: string; scriptName: string }> };
}

function setup(options?: { accountApps?: boolean }): Setup {
  const home = createTempDirSync("amble-account-wire-", { cleanup: "manual" });
  homes.push(home);
  const store = new AccountAccessStore(home, "host-a");
  const current = { accountId: USER_ID };
  const targets = { value: [TARGET] };
  let port: AppUserAdmission | null = null;
  const host = new PrivatePreviewHost({
    pairings: new PairingSnapshot(home),
    serverId: "host-a",
    home,
    resolve: () => ({ port: 4321, runtimeId: "runtime" }),
    launch: async () => {},
    isConfiguredService: async (candidate) =>
      targets.value.some(
        (target) =>
          target.workspaceId === candidate.workspaceId &&
          target.scriptName === candidate.scriptName,
      ),
    ...(options?.accountApps === false ? {} : { accountApps: () => port }),
  });
  hosts.push(host);
  const verify: AccountSessionVerifier = vi.fn(async (token: string, signal: AbortSignal) => {
    if (signal.aborted || token !== TOKEN) throw new Error("unverified");
    return { userId: current.accountId, sessionId: SESSION_ID };
  });
  port = createAppUserAdmission({
    store,
    verify,
    allowsTesterGrant: (grantId, target) => host.access.allows(grantId, target),
    syncApps: () => {
      store.syncApps(targets.value);
    },
  });
  const [app] = store.syncApps([TARGET]);
  return { home, host, store, appId: app!.appId, current, targets };
}

function peerOf(attach: (socket: PreviewSocket) => void) {
  const received: unknown[] = [];
  const waiters: Array<(value: unknown) => void> = [];
  const socket = Object.assign(new EventEmitter(), {
    send: vi.fn((data: string) => {
      const value = JSON.parse(data);
      const waiter = waiters.shift();
      if (waiter) waiter(value);
      else received.push(value);
    }),
    close: vi.fn(() => {
      socket.emit("close");
    }),
  });
  const next = () => {
    const queued = received.shift();
    if (queued !== undefined) return Promise.resolve(queued as Record<string, unknown>);
    return new Promise<Record<string, unknown>>((resolve) =>
      waiters.push((value) => resolve(value as Record<string, unknown>)),
    );
  };
  attach(socket);
  return { socket, next };
}

async function exchange(
  host: PrivatePreviewHost,
  input: {
    operation: "preview.link" | "preview.enroll";
    authority: string;
    envelope: Record<string, unknown>;
  },
  relay = false,
): Promise<Record<string, unknown>> {
  const key = createSigningIdentity();
  const peer = peerOf((socket) => (relay ? host.attach(socket) : host.attachLocal(socket)));
  peer.socket.emit(
    "message",
    JSON.stringify({
      type: "amble.identity.challenge",
      operation: input.operation,
      publicKey: key.publicKey,
      authorityDigest: identityAuthorityDigest(input.authority),
    }),
  );
  const challenge = (await peer.next()) as unknown as Parameters<typeof signClientIdentity>[1];
  peer.socket.emit(
    "message",
    JSON.stringify({
      ...input.envelope,
      identity: { signature: signClientIdentity(key.seed, challenge) },
    }),
  );
  return peer.next();
}

async function plain(
  host: PrivatePreviewHost,
  envelope: Record<string, unknown>,
  relay = false,
): Promise<Record<string, unknown>> {
  const peer = peerOf((socket) => (relay ? host.attach(socket) : host.attachLocal(socket)));
  peer.socket.emit("message", JSON.stringify(envelope));
  return peer.next();
}

function pairedAppUser(f: Setup) {
  return enrollTest(f.host.access, f.host.access.approve("App user phone", TARGET));
}

function associate(f: Setup, credential: string) {
  return exchange(f.host, {
    operation: "preview.link",
    authority: credential,
    envelope: { type: "amble.preview.associate", credential, accessToken: TOKEN },
  });
}

function restore(f: Setup, relay = false) {
  return exchange(
    f.host,
    {
      operation: "preview.enroll",
      authority: TOKEN,
      envelope: { type: "amble.preview.restore", accessToken: TOKEN },
    },
    relay,
  );
}

test("a paired app user can associate its account while paired", async () => {
  const f = setup();
  const grant = pairedAppUser(f);
  await expect(associate(f, grant.credential)).resolves.toEqual({
    type: "amble.preview.associated",
    appId: f.appId,
  });
  expect(
    f.store.resolve(USER_ID, (grantId, target) => f.host.access.allows(grantId, target)).apps,
  ).toEqual([expect.objectContaining({ appId: f.appId, ...TARGET })]);
});

test("association denials stay bounded, leak nothing and fail closed", async () => {
  const f = setup();
  const grant = pairedAppUser(f);
  const denied = async (input: { credential: string; accessToken: string }) => {
    const response = await exchange(f.host, {
      operation: "preview.link",
      authority: input.credential,
      envelope: { type: "amble.preview.associate", ...input },
    });
    expect(response).toEqual(DENIAL);
    expect(JSON.stringify(response)).not.toContain(TOKEN);
  };
  await denied({ credential: "forged", accessToken: TOKEN });
  await denied({ credential: grant.credential, accessToken: "too-short" });
  await denied({ credential: grant.credential, accessToken: "x".repeat(5000) });
  f.host.access.revoke(grant.id);
  await denied({ credential: grant.credential, accessToken: TOKEN });
});

test("restoration resolves exactly the tester's apps and feeds the existing preview path", async () => {
  const f = setup();
  const grant = pairedAppUser(f);
  await associate(f, grant.credential);
  const approve = vi.spyOn(f.host.access, "approve");
  const enroll = vi.spyOn(f.host.access, "enroll");
  const restored = await restore(f);
  expect(restored.type).toBe("amble.preview.restored");
  const grants = restored.grants as Array<{ appId: string; target: unknown; credential: string }>;
  expect(grants).toEqual([{ appId: f.appId, target: TARGET, credential: expect.any(String) }]);
  // No one-time invitation is created or consumed for fan-out.
  expect(approve).not.toHaveBeenCalled();
  expect(enroll).not.toHaveBeenCalled();
  // The restored credential drives the existing local preview path.
  const opened = await plain(f.host, {
    type: "amble.preview.open",
    credential: grants[0]!.credential,
  });
  expect(opened.token).toEqual(expect.any(String));
  // Derived grants are memory-only; a restarted host does not honor them.
  const restarted = new PreviewAccess(new PairingSnapshot(f.home), () => {});
  expect(() => restarted.authenticate(grants[0]!.credential)).toThrow("PREVIEW_ACCESS_DENIED");
  expect(f.host.access.list()).toHaveLength(1);
});

test("restoration refuses owners, empty users, revoked grants and a changed app id", async () => {
  const f = setup();
  const grant = pairedAppUser(f);
  await associate(f, grant.credential);

  // Owner sessions use owner/developer admission, not this lane.
  f.store.bindOwner(OWNER_ID);
  f.current.accountId = OWNER_ID;
  await expect(restore(f)).resolves.toEqual(DENIAL);
  // An account with no live association cannot restore.
  f.current.accountId = OTHER_ID;
  await expect(restore(f)).resolves.toEqual(DENIAL);
  f.current.accountId = USER_ID;
  await expect(restore(f)).resolves.toMatchObject({ type: "amble.preview.restored" });

  // Revoking the original grant denies restoration.
  f.host.access.revoke(grant.id);
  await expect(restore(f)).resolves.toEqual(DENIAL);

  // A removed and recreated target gets a new stable app id.
  const changed = setup();
  const changedGrant = pairedAppUser(changed);
  await associate(changed, changedGrant.credential);
  changed.targets.value = [];
  await expect(restore(changed)).resolves.toEqual(DENIAL);
  changed.targets.value = [TARGET];
  await expect(restore(changed)).resolves.toEqual(DENIAL);
});

test("a restored credential cannot create the association that justifies it", async () => {
  const f = setup();
  const grant = pairedAppUser(f);
  await associate(f, grant.credential);
  const restored = await restore(f);
  const credential = (restored.grants as Array<{ credential: string }>)[0]!.credential;
  await expect(associate(f, credential)).resolves.toEqual(DENIAL);
});

test("an unconfigured host and malformed envelopes fail closed", async () => {
  const unconfigured = setup({ accountApps: false });
  await expect(restore(unconfigured)).resolves.toEqual(DENIAL);

  const f = setup();
  await expect(
    plain(f.host, { type: "amble.preview.restore", accessToken: TOKEN }),
  ).resolves.toEqual(DENIAL);
  await expect(
    plain(f.host, {
      type: "amble.preview.restore",
      accessToken: TOKEN,
      identity: { signature: "A".repeat(86) + "==" },
      role: "owner",
    }),
  ).resolves.toEqual(DENIAL);
});

test("a restored app-only grant opens a paid relay preview, is refused on Free, and still respects revocation", async () => {
  const f = setup();
  const grant = pairedAppUser(f);
  await associate(f, grant.credential);
  const restored = await restore(f, true);
  expect(restored.type).toBe("amble.preview.restored");
  const credential = (restored.grants as Array<{ credential: string }>)[0]!.credential;
  // Free is local and LAN only: the same grant is refused on the relay for the host's plan.
  await expect(plain(f.host, { type: "amble.preview.open", credential }, true)).resolves.toEqual({
    type: "amble.preview.denied",
    code: "PREVIEW_PAID_REQUIRED",
  });
  f.host.entitlement.update({
    tier: "premium",
    expiresAt: new Date(Date.now() + 90_000).toISOString(),
    membershipExpiresAt: new Date(Date.now() + 300_000).toISOString(),
  });
  const lease = await plain(f.host, { type: "amble.preview.open", credential }, true);
  expect(lease.token).toBeTypeOf("string");
  f.host.entitlement.update(null);
  await expect(
    plain(f.host, { type: "amble.preview.status", credential, token: lease.token }, true),
  ).resolves.not.toEqual({ active: true });
  f.host.access.revoke(grant.id);
  await expect(plain(f.host, { type: "amble.preview.open", credential }, true)).resolves.toEqual(
    DENIAL,
  );
});

test("no account token or plaintext credential is persisted", async () => {
  const f = setup();
  const grant = pairedAppUser(f);
  await associate(f, grant.credential);
  const restored = await restore(f);
  const credential = (restored.grants as Array<{ credential: string }>)[0]!.credential;
  const snapshot = pairingTestSql(f.home, "SELECT snapshot FROM authority WHERE id=1") as {
    snapshot: string;
  };
  expect(snapshot.snapshot).not.toContain(TOKEN);
  expect(snapshot.snapshot).not.toContain(grant.credential);
  expect(snapshot.snapshot).not.toContain(credential);
  expect(readFileSync(join(f.home, "account-access.json"), "utf8")).not.toContain(TOKEN);
  expect(JSON.stringify(restored)).not.toContain(TOKEN);
  expect(JSON.stringify(restored)).not.toContain(USER_ID);
});
