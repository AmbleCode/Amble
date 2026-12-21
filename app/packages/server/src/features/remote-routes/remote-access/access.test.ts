import { enrollTest, verifiedTestIdentity } from "../../pairing/client-identity/testing.js";
import { PairingSnapshot, closeTestSnapshots } from "../../pairing/client-identity/testing.js";
import { mkdtempSync, readFileSync, rmSync as originalrmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createHash, createHmac, randomInt } from "node:crypto";
import {
  OWNER_BROWSER_LAN_PROOF_WINDOW_MS,
  ownerBrowserLanProofMessage,
} from "@getpaseo/protocol/owner-lan";
import { createSigningIdentity } from "@getpaseo/relay/e2ee";
import { expect, test, vi } from "vitest";
import { RemoteAccess } from "./access.js";
import { createOwnerAccountAuthorizer } from "./owner-account.js";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";

vi.mock("node:crypto", async (importOriginal) => {
  const crypto = await importOriginal<typeof import("node:crypto")>();
  return {
    ...crypto,
    randomInt: vi.fn((min: number, max: number) => crypto.randomInt(min, max)),
  };
});

// pairingComputerLabel() falls back to "This computer" only when the host
// reports no name. Stub the empty case so the assertion is independent of
// the machine running the suite.
vi.mock("node:os", async (importOriginal) => {
  const os = await importOriginal<typeof import("node:os")>();
  return { ...os, hostname: () => "" };
});

test("owner codes preserve zero padding and retry collisions across the complete unbiased range", () => {
  const home = mkdtempSync(path.join(tmpdir(), "amble-owner-code-"));
  const random = vi.mocked(randomInt);
  random.mockClear();
  random
    .mockImplementationOnce(() => 0)
    .mockImplementationOnce(() => 0)
    .mockImplementationOnce(() => 999999);
  try {
    const access = new RemoteAccess(new PairingSnapshot(home), () => {});
    const first = access.approve({ label: "First", permissions: [...OWNER_PERMISSIONS] });
    const second = access.approve({ label: "Second", permissions: [...OWNER_PERMISSIONS] });
    expect(first.code).toBe("000000");
    expect(second.code).toBe("999999");
    expect(random.mock.calls).toEqual([
      [0, 1000000],
      [0, 1000000],
      [0, 1000000],
    ]);
    expect(enrollTest(access, first.code).label).toBe("First");
    expect(enrollTest(access, second.code).label).toBe("Second");
    expect(() => enrollTest(access, first.code)).toThrow("OWNER_INVITATION_DENIED");
  } finally {
    random.mockReset();
    rmSync(home, { recursive: true, force: true });
  }
});

test("owner invitations persist explicit permissions and hashed credentials, and revocation survives restart", () => {
  const home = mkdtempSync(path.join(tmpdir(), "amble-owner-grant-"));
  try {
    const revoked: string[] = [];
    const access = new RemoteAccess(new PairingSnapshot(home), (id) => revoked.push(id));
    expect(() =>
      access.approve({ label: "Retired Hub access", permissions: ["hub.execute"] }),
    ).toThrow("OWNER_PERMISSION_REVIEW_REQUIRED");
    const invitation = access.approve({
      permissions: [...OWNER_PERMISSIONS],
    });
    expect(invitation.code).toMatch(/^\d{6}$/);
    const enrolled = enrollTest(access, invitation.code, "Pixel 10");
    expect(enrolled.label).toBe("Pixel 10");
    expect(access.list()[0]).toEqual(
      expect.objectContaining({ pairedBy: "This computer", pairedAt: expect.any(Number) }),
    );
    expect(access.list()[0]?.lastSeenAt).toBeUndefined();
    access.markSeen(enrolled.principalId);
    expect(access.list()[0]?.lastSeenAt).toEqual(expect.any(Number));
    expect(() => enrollTest(access, invitation.code)).toThrow("OWNER_INVITATION_DENIED");
    expect(() => access.authenticate("unissued")).toThrow("OWNER_CREDENTIAL_DENIED");
    const persisted = readFileSync(path.join(home, "client-pairings.v1.sqlite"), "utf8");
    expect(persisted).not.toContain(enrolled.credential);
    expect(persisted).not.toContain(invitation.code);
    expect(new PairingSnapshot(home).read().owners[0]).not.toHaveProperty("role");
    const restarted = new RemoteAccess(new PairingSnapshot(home), (id) => revoked.push(id));
    expect(restarted.authenticate(enrolled.credential).permissions).toEqual([...OWNER_PERMISSIONS]);
    restarted.revoke(enrolled.principalId);
    expect(revoked).toEqual([enrolled.principalId]);
    expect(() =>
      new RemoteAccess(new PairingSnapshot(home), () => {}).authenticate(enrolled.credential),
    ).toThrow("OWNER_CREDENTIAL_DENIED");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("owner invitations can grant a chosen permission group subset", () => {
  const home = mkdtempSync(path.join(tmpdir(), "amble-owner-permission-groups-"));
  try {
    const access = new RemoteAccess(new PairingSnapshot(home), () => {});
    const chosen = ["workspace.read", "workspace.write"];
    const invitation = access.approve({ label: "Tablet", permissions: chosen });
    const enrolled = enrollTest(access, invitation.code);
    expect(access.authenticate(enrolled.credential).permissions).toEqual(chosen);
    expect(access.list()[0]?.permissions).toEqual(chosen);
    expect(() => access.approve({ label: "Hub", permissions: ["hub.execute"] })).toThrow(
      "OWNER_PERMISSION_REVIEW_REQUIRED",
    );
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("editing a paired Owner device updates live authority and survives restart", () => {
  const home = mkdtempSync(path.join(tmpdir(), "amble-owner-permission-edit-"));
  try {
    const changes: Array<{
      principalId: string;
      permissions: readonly string[];
      removed: boolean;
    }> = [];
    const access = new RemoteAccess(new PairingSnapshot(home), () => {});
    access.onPermissionsChanged((principalId, permissions, removed) =>
      changes.push({ principalId, permissions, removed }),
    );
    const enrolled = enrollTest(
      access,
      access.approve({ label: "Laptop", permissions: [...OWNER_PERMISSIONS] }).code,
    );
    const next = ["daemon.read", "workspace.read"];
    expect(access.setPermissions(enrolled.principalId, next)).toEqual(next);
    expect(access.authenticate(enrolled.credential).permissions).toEqual(next);
    expect(access.list()[0]?.permissions).toEqual(next);
    expect(changes).toEqual([
      { principalId: enrolled.principalId, permissions: next, removed: true },
    ]);
    expect(() => access.setPermissions(enrolled.principalId, ["hub.execute"])).toThrow(
      "OWNER_PERMISSION_REVIEW_REQUIRED",
    );
    expect(() => access.setPermissions(enrolled.principalId, [])).toThrow(
      "OWNER_PERMISSION_REVIEW_REQUIRED",
    );
    access.setPermissions(enrolled.principalId, next);
    expect(changes.at(-1)?.removed).toBe(false);
    const restarted = new RemoteAccess(new PairingSnapshot(home), () => {});
    expect(restarted.authenticate(enrolled.credential).permissions).toEqual(next);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("browser LAN upgrade proof is pinned to a live pairing, host, and time window", () => {
  const home = mkdtempSync(path.join(tmpdir(), "amble-browser-lan-proof-"));
  try {
    const access = new RemoteAccess(new PairingSnapshot(home), () => {});
    const enrolled = enrollTest(
      access,
      access.approve({ permissions: [...OWNER_PERMISSIONS] }).code,
    );
    const now = 5 * OWNER_BROWSER_LAN_PROOF_WINDOW_MS;
    const proof = (serverId: string, window: number) =>
      createHmac("sha256", createHash("sha256").update(enrolled.credential).digest())
        .update(ownerBrowserLanProofMessage(serverId, window))
        .digest("base64url");
    expect(access.allowsBrowserLanProof(proof("host", 5), "host", now)).toBe(true);
    expect(access.allowsBrowserLanProof(proof("host", 4), "host", now)).toBe(true);
    expect(access.allowsBrowserLanProof(proof("other", 5), "host", now)).toBe(false);
    expect(access.allowsBrowserLanProof(proof("host", 2), "host", now)).toBe(false);
    expect(access.allowsBrowserLanProof("bad", "host", now)).toBe(false);
    access.revoke(enrolled.principalId);
    expect(access.allowsBrowserLanProof(proof("host", 5), "host", now)).toBe(false);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("account switch retires only owner principals enrolled through the previous account", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "amble-owner-account-switch-"));
  const accountA = "11111111-1111-4111-8111-111111111111";
  const accountB = "22222222-2222-4222-8222-222222222222";
  const sessionId = "33333333-3333-4333-8333-333333333333";
  const authorize = (accountId: string) =>
    createOwnerAccountAuthorizer({
      ownerAccountId: () => accountId,
      verify: async () => ({ userId: accountId, sessionId }),
    });
  try {
    const revoked: string[] = [];
    const access = new RemoteAccess(new PairingSnapshot(home), (id) => revoked.push(id));
    const manual = enrollTest(access, access.approve({ permissions: [...OWNER_PERMISSIONS] }).code);
    const enrolledA = access.enrollAccountOwner(
      verifiedTestIdentity("token-a", "owner.account"),
      await authorize(accountA)("token-a", new AbortController().signal),
    );
    const enrolledB = access.enrollAccountOwner(
      verifiedTestIdentity("token-b", "owner.account"),
      await authorize(accountB)("token-b", new AbortController().signal),
    );
    // The account link never reaches the owner listing.
    expect(access.list().every((owner) => !("accountId" in owner))).toBe(true);
    expect(access.allowsAccountOwner(manual.principalId, accountA)).toBe(false);
    expect(access.allowsAccountOwner(enrolledA.principalId, accountA)).toBe(true);
    expect(access.allowsAccountOwner(enrolledA.principalId, accountB)).toBe(false);
    expect("accountId" in access.requirePrincipal(enrolledA.principalId)).toBe(false);
    access.revokeEnrolledAccountOwners(accountB);
    expect(access.allowsAccountOwner(enrolledA.principalId, accountA)).toBe(false);
    expect(access.allowsAccountOwner(enrolledB.principalId, accountB)).toBe(true);
    expect(revoked).toEqual([enrolledA.principalId]);
    expect(access.authenticate(enrolledB.credential).principalId).toBe(enrolledB.principalId);
    expect(access.authenticate(manual.credential).principalId).toBe(manual.principalId);
    access.revokeEnrolledAccountOwners(null);
    expect(revoked).toEqual([enrolledA.principalId, enrolledB.principalId]);
    expect(() => access.authenticate(enrolledA.credential)).toThrow("OWNER_CREDENTIAL_DENIED");
    expect(access.authenticate(manual.credential).principalId).toBe(manual.principalId);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("work stamped with a retired account grant follows the same device's newer grant only", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "amble-owner-rotation-"));
  const accountA = "11111111-1111-4111-8111-111111111111";
  const accountB = "22222222-2222-4222-8222-222222222222";
  const sessionId = "33333333-3333-4333-8333-333333333333";
  const authorize = (accountId: string) =>
    createOwnerAccountAuthorizer({
      ownerAccountId: () => accountId,
      verify: async () => ({ userId: accountId, sessionId }),
    });
  const enroll = async (accountId: string, key: ReturnType<typeof createSigningIdentity>) =>
    access.enrollAccountOwner(
      verifiedTestIdentity("token", "owner.account", key),
      await authorize(accountId)("token", new AbortController().signal),
    );
  const deviceKey = createSigningIdentity();
  const otherKey = createSigningIdentity();
  const access = new RemoteAccess(new PairingSnapshot(home), () => {});
  try {
    const first = await enroll(accountA, deviceKey);
    const otherDevice = await enroll(accountA, otherKey);
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = await enroll(accountA, deviceKey);
    access.revoke(first.principalId);
    // The retired grant itself can no longer sign in, but its stamped work continues.
    expect(() => access.authenticate(first.credential)).toThrow("OWNER_CREDENTIAL_DENIED");
    expect(access.requirePrincipal(first.principalId).principalId).toBe(second.principalId);
    expect(access.allowsAccountOwner(first.principalId, accountA)).toBe(false);
    // A retired grant of another device does not move onto this device's grant.
    access.revoke(otherDevice.principalId);
    expect(() => access.requirePrincipal(otherDevice.principalId)).toThrow(
      "OWNER_CREDENTIAL_DENIED",
    );
    // Revoking the live grant leaves nothing to follow.
    access.revoke(second.principalId);
    expect(() => access.requirePrincipal(first.principalId)).toThrow("OWNER_CREDENTIAL_DENIED");
    expect(() => access.requirePrincipal(second.principalId)).toThrow("OWNER_CREDENTIAL_DENIED");
    // A different account on the same device key is not a successor.
    const third = await enroll(accountA, deviceKey);
    await new Promise((resolve) => setTimeout(resolve, 5));
    const switched = await enroll(accountB, deviceKey);
    access.revoke(third.principalId);
    expect(() => access.requirePrincipal(third.principalId)).toThrow("OWNER_CREDENTIAL_DENIED");
    expect(access.requirePrincipal(switched.principalId).principalId).toBe(switched.principalId);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a manually paired owner grant never rotates to a newer grant", () => {
  const home = mkdtempSync(path.join(tmpdir(), "amble-owner-rotation-manual-"));
  try {
    const access = new RemoteAccess(new PairingSnapshot(home), () => {});
    const key = createSigningIdentity();
    const pair = () => {
      const { code } = access.approve({ permissions: [...OWNER_PERMISSIONS] });
      return access.enroll(code, verifiedTestIdentity(code, "owner.enroll", key));
    };
    const first = pair();
    pair();
    access.revoke(first.principalId);
    expect(() => access.requirePrincipal(first.principalId)).toThrow("OWNER_CREDENTIAL_DENIED");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the issuer-named device outranks the client-reported model, which remains the fallback", () => {
  const home = mkdtempSync(path.join(tmpdir(), "amble-owner-name-"));
  try {
    const access = new RemoteAccess(new PairingSnapshot(home), () => {});
    const named = access.approve({ label: "Jon's laptop", permissions: [...OWNER_PERMISSIONS] });
    expect(enrollTest(access, named.code, "SM-A505G").label).toBe("Jon's laptop");
    const unnamed = access.approve({ permissions: [...OWNER_PERMISSIONS] });
    expect(enrollTest(access, unnamed.code, "SM-A505G").label).toBe("SM-A505G");
    const bare = access.approve({ permissions: [...OWNER_PERMISSIONS] });
    expect(enrollTest(access, bare.code).label).toBe("Owner device");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

const rmSync: typeof originalrmSync = (...args) => {
  closeTestSnapshots();
  return originalrmSync(...args);
};
