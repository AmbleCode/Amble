import { EventEmitter } from "node:events";
import {
  createSigningIdentity,
  identityAuthorityDigest,
  signClientIdentity,
} from "@getpaseo/relay/e2ee";
import { invitationPermissions } from "@getpaseo/protocol/invitation-permissions";
import { afterEach, expect, test, vi } from "vitest";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import { createConfiguredAccountOwnerAdmission } from "../../../server/account-owner-admission.js";
import { closeTestSnapshots, enrollTest, PairingSnapshot } from "../client-identity/testing.js";
import { PreviewAccess } from "../../mobile-viewer/client-preview/access.js";
import { assertVerifiedOwnerAccount } from "../../remote-routes/remote-access/owner-account.js";
import { RemoteOwnerAdmission } from "../../remote-routes/remote-access/index.js";
import {
  AccountAccessStore,
  createOwnerSessionVerifier,
  type AccountAccessPolicy,
} from "./index.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const TOKEN = "account-token-abcdefghijklmnopqrstuvwxyz";
const OWNER_ID = "10fbfcd2-6ca8-4c2a-911d-75ecb191897c";
const USER_ID = "7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
const OTHER_ID = "9b2f0c6a-1f3d-4a2e-8f7c-2b1d4e5a6c7b";
const SESSION_ID = "00000000-0000-4000-8000-000000000001";
const TARGET = { workspaceId: "workspace-a", scriptName: "web" };
const signal = () => new AbortController().signal;
const homes: string[] = [];

afterEach(() => {
  closeTestSnapshots();
  for (const home of homes.splice(0)) removeTempDirSync(home);
});

function fixture() {
  const home = createTempDirSync("amble-owner-admission-", { cleanup: "manual" });
  homes.push(home);
  const store = new AccountAccessStore(home, "host-a");
  const preview = new PreviewAccess(new PairingSnapshot(home), () => {});
  const allows: AccountAccessPolicy["allowsTesterGrant"] = (grantId, target) =>
    preview.allows(grantId, target);
  return { home, store, preview, allows };
}

function accountSession(accountId: string, role: "owner" | "tester") {
  return { role, hostId: "host-a", accountId, sessionId: SESSION_ID, apps: [] } as const;
}

function socket() {
  return Object.assign(new EventEmitter(), {
    send: vi.fn(async (_data: string) => {}),
    close: vi.fn(),
  });
}

function proveAccount(peer: ReturnType<typeof socket>) {
  const key = createSigningIdentity();
  peer.emit(
    "message",
    JSON.stringify({
      type: "lyre.identity.challenge",
      operation: "owner.account",
      publicKey: key.publicKey,
      authorityDigest: identityAuthorityDigest(TOKEN),
    }),
  );
  return (challenge: unknown) =>
    peer.emit(
      "message",
      JSON.stringify({
        type: "lyre.owner.account",
        accessToken: TOKEN,
        identity: { signature: signClientIdentity(key.seed, challenge) },
        deviceModel: "Reviewer phone",
      }),
    );
}

function composedAdmission(f: ReturnType<typeof fixture>, currentAccount: () => string) {
  const authorizer = createConfiguredAccountOwnerAdmission({
    store: f.store,
    verify: vi.fn(async (_token: string, s: AbortSignal) => {
      if (s.aborted) throw new Error("aborted");
      return { userId: currentAccount(), sessionId: SESSION_ID };
    }),
    ownerAccountId: () => f.store.ownerAccountId(),
    allowsTesterGrant: f.allows,
    syncApps: vi.fn(),
  });
  return new RemoteOwnerAdmission(new PairingSnapshot(f.home), "host-a", undefined, authorizer);
}

test("the owner verifier refuses a tester decision and maps owner identity through", async () => {
  const syncApps = vi.fn();
  const sessions = vi.fn(async () => accountSession(USER_ID, "tester"));
  const verifier = createOwnerSessionVerifier({ sessions, syncApps });
  await expect(verifier(TOKEN, signal())).rejects.toThrow("OWNER_ACCOUNT_DENIED");
  expect(syncApps).toHaveBeenCalledTimes(1);

  const ownerSessions = vi.fn(async () => accountSession(OWNER_ID, "owner"));
  await expect(
    createOwnerSessionVerifier({ sessions: ownerSessions })(TOKEN, signal()),
  ).resolves.toEqual({ userId: OWNER_ID, sessionId: SESSION_ID });
});

test("account admission stays unconfigured without a store or verifier", () => {
  const f = fixture();
  const verify = vi.fn(async () => ({ userId: OWNER_ID, sessionId: SESSION_ID }));
  const input = {
    ownerAccountId: () => f.store.ownerAccountId(),
    allowsTesterGrant: f.allows,
  };
  expect(createConfiguredAccountOwnerAdmission({ ...input, store: null, verify })).toBeNull();
  expect(
    createConfiguredAccountOwnerAdmission({ ...input, store: f.store, verify: null }),
  ).toBeNull();
});

test("an owner session admits through the resolved decision and syncs app targets first", async () => {
  const f = fixture();
  f.store.bindOwner(OWNER_ID);
  const verify = vi.fn(async () => ({ userId: OWNER_ID, sessionId: SESSION_ID }));
  const syncApps = vi.fn();
  const authorizer = createConfiguredAccountOwnerAdmission({
    store: f.store,
    verify,
    ownerAccountId: () => f.store.ownerAccountId(),
    allowsTesterGrant: f.allows,
    syncApps,
  });
  const admitted = await authorizer!(TOKEN, signal());
  expect(admitted.userId).toBe(OWNER_ID);
  expect(admitted.sessionId).toBe(SESSION_ID);
  assertVerifiedOwnerAccount(admitted);
  expect(syncApps).toHaveBeenCalledTimes(1);
  expect(verify).toHaveBeenCalledTimes(1);
});

test("an app user with a live original grant is refused after the host decision runs", async () => {
  const f = fixture();
  f.store.bindOwner(OWNER_ID);
  const [app] = f.store.syncApps([TARGET]);
  let live = true;
  const allows: AccountAccessPolicy["allowsTesterGrant"] = (grantId) =>
    live && grantId === "device-1";
  f.store.associateTester(
    { accountId: USER_ID, appId: app.appId, deviceGrantId: "device-1" },
    allows,
  );
  const resolve = vi.fn((accountId: string, checker: AccountAccessPolicy["allowsTesterGrant"]) =>
    f.store.resolve(accountId, checker),
  );
  const authorizer = createConfiguredAccountOwnerAdmission({
    store: { resolve },
    verify: vi.fn(async () => ({ userId: USER_ID, sessionId: SESSION_ID })),
    ownerAccountId: () => f.store.ownerAccountId(),
    allowsTesterGrant: allows,
  });
  await expect(authorizer!(TOKEN, signal())).rejects.toThrow("OWNER_ACCOUNT_DENIED");
  expect(resolve).toHaveBeenCalledWith(USER_ID, allows);
  live = false;
  await expect(authorizer!(TOKEN, signal())).rejects.toThrow("OWNER_ACCOUNT_DENIED");
});

test("a failing session verifier denies with the bounded owner code", async () => {
  const f = fixture();
  f.store.bindOwner(OWNER_ID);
  const authorizer = createConfiguredAccountOwnerAdmission({
    store: f.store,
    verify: vi.fn(async () => {
      throw new Error("service down");
    }),
    ownerAccountId: () => f.store.ownerAccountId(),
    allowsTesterGrant: f.allows,
  });
  await expect(authorizer!(TOKEN, signal())).rejects.toThrow("OWNER_ACCOUNT_DENIED");
});

test("lyre.owner.account enrolls the bound owner through the host decision", async () => {
  const f = fixture();
  f.store.bindOwner(OWNER_ID);
  const admission = composedAdmission(f, () => OWNER_ID);
  try {
    const peer = socket();
    admission.attach(
      peer,
      vi.fn(async () => {}),
      vi.fn(),
    );
    const answer = proveAccount(peer);
    await vi.waitFor(() => expect(peer.send).toHaveBeenCalledTimes(1));
    answer(JSON.parse(peer.send.mock.calls[0]![0]));
    await vi.waitFor(() => expect(peer.send).toHaveBeenCalledTimes(2));
    const enrollment = JSON.parse(peer.send.mock.calls[1]![0]);
    // The reply names only what every released app can read (an unknown name makes it
    // refuse the enrollment); the computer keeps the full Owner list.
    expect(enrollment).toMatchObject({
      label: "Reviewer phone",
      permissions: invitationPermissions(OWNER_PERMISSIONS),
    });
    const principal = admission.access.authenticate(enrollment.credential);
    expect(principal.principalId).toBe(enrollment.principalId);
    expect(principal.permissions).toEqual([...OWNER_PERMISSIONS]);
    peer.emit("close");
  } finally {
    admission.close();
  }
});

test("an app user is refused at lyre.owner.account through revocation and account switch", async () => {
  const f = fixture();
  f.store.bindOwner(OWNER_ID);
  const [app] = f.store.syncApps([TARGET]);
  const grant = enrollTest(f.preview, f.preview.approve("App user phone", TARGET));
  f.store.associateTester(
    { accountId: USER_ID, appId: app.appId, deviceGrantId: grant.id },
    f.allows,
  );
  let current = USER_ID;
  const admission = composedAdmission(f, () => current);
  try {
    const denied = async () => {
      const peer = socket();
      admission.attach(
        peer,
        vi.fn(async () => {}),
        vi.fn(),
      );
      const answer = proveAccount(peer);
      await vi.waitFor(() => expect(peer.send).toHaveBeenCalledTimes(1));
      answer(JSON.parse(peer.send.mock.calls[0]![0]));
      await vi.waitFor(() => expect(peer.send).toHaveBeenCalledTimes(2));
      expect(JSON.parse(peer.send.mock.calls[1]![0])).toEqual({
        type: "lyre.identity.denied",
        code: "OWNER_ACCOUNT_DENIED",
      });
      peer.emit("close");
    };
    await denied();
    f.preview.revoke(grant.id);
    await denied();
    current = OWNER_ID;
    f.store.bindOwner(OTHER_ID);
    await denied();
  } finally {
    admission.close();
  }
});
