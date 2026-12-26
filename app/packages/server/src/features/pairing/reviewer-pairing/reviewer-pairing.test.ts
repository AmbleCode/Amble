import { generateKeyPairSync, randomBytes, randomUUID, sign, createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import {
  createSigningIdentity,
  identityAuthorityDigest,
  signClientIdentity,
} from "@getpaseo/relay/e2ee";
import {
  DEVELOPER_PERMISSIONS,
  DeveloperInvitationSchema,
} from "@getpaseo/protocol/developer-access";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import {
  PairingSnapshot,
  closeTestSnapshots,
  verifiedTestIdentity,
  pairingTestSql,
} from "../client-identity/testing.js";
import { RemoteAccess } from "../../remote-routes/remote-access/access.js";
import { RemoteOwnerAdmission } from "../../remote-routes/remote-access/index.js";
import {
  ReviewerPairing,
  REVIEWER_CODE_PREFIX,
  createReviewerVerifier,
  reviewerCodeHash,
  reviewerPolicyMessage,
  verifyPinnedReviewerPolicy,
  type ReviewerPolicy,
} from "./index.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const authority = generateKeyPairSync("ed25519");
const publicKey = authority.publicKey.export({ type: "spki", format: "pem" }).toString();
const verifier = createReviewerVerifier(publicKey);
const host = { serverId: "review-host", daemonPublicKeyB64: randomBytes(32).toString("base64") };
const homes: string[] = [];
function fixture(faults = {}, prefix: string = REVIEWER_CODE_PREFIX) {
  const home = createTempDirSync("amble-reviewer-fixture-", { cleanup: "manual" });
  homes.push(home);
  const store = new PairingSnapshot(home, faults);
  const code = prefix + randomBytes(32).toString("base64url");
  const policy: ReviewerPolicy = {
    v: 1,
    policyId: randomUUID(),
    ...host,
    codeHash: reviewerCodeHash(code),
    label: "Review device",
    projectIds: ["demo"],
    confirmHostExecution: true,
  };
  const envelope = {
    policy,
    signature: sign(null, reviewerPolicyMessage(policy), authority.privateKey).toString("base64"),
  };
  const pairing = new ReviewerPairing(store, host, verifier);
  return {
    home,
    store,
    code,
    policy,
    envelope,
    pairing,
    access: new RemoteAccess(store, vi.fn(), pairing),
  };
}
const enroll = (access: RemoteAccess, code: string, key = createSigningIdentity()) =>
  access.enroll(code, verifiedTestIdentity(code, "owner.enroll", key));
afterEach(() => {
  vi.useRealTimers();
  closeTestSnapshots();
  for (const home of homes.splice(0)) removeTempDirSync(home);
});

test("signed authority binds host, code, scope and host execution disclosure; the production pin rejects test keys", () => {
  const f = fixture();
  expect(verifier(f.envelope, host)).toEqual(f.policy);
  expect(verifyPinnedReviewerPolicy(f.envelope, host)).toBeNull();
  for (const policy of [
    { ...f.policy, projectIds: ["private"] },
    { ...f.policy, serverId: "other" },
    { ...f.policy, daemonPublicKeyB64: randomBytes(32).toString("base64") },
    { ...f.policy, confirmHostExecution: false },
    { ...f.policy, projectIds: [] },
    { ...f.policy, projectIds: ["demo", "demo"] },
    { ...f.policy, persistent: true },
  ])
    expect(verifier({ ...f.envelope, policy }, host)).toBeNull();
  expect(() => f.pairing.provision(f.envelope, ["private"])).toThrow("REVIEWER_PAIRING_DENIED");
  expect(() => reviewerCodeHash("123456")).toThrow("REVIEWER_PAIRING_DENIED");
  expect(() => reviewerCodeHash(REVIEWER_CODE_PREFIX + "A".repeat(42) + "B")).toThrow(
    "REVIEWER_PAIRING_DENIED",
  );
});

test("a reusable QR enrolls distinct Developer devices after months and a real database reopen", () => {
  const f = fixture();
  f.pairing.provision(f.envelope, ["demo"]);
  const first = enroll(f.access, f.code);
  expect(first.permissions).toEqual([...DEVELOPER_PERMISSIONS]);
  expect(first.developer?.projectIds).toEqual(["demo"]);
  expect(() => f.access.requireAccountManager(first.credential)).toThrow("OWNER_CREDENTIAL_DENIED");
  f.store.close();
  vi.useFakeTimers({ now: Date.now() + 366 * 86400000 });
  const store = new PairingSnapshot(f.home);
  const restarted = new RemoteAccess(store, vi.fn(), new ReviewerPairing(store, host, verifier));
  const second = enroll(restarted, f.code);
  expect(second.principalId).not.toBe(first.principalId);
  expect(second.credential).not.toBe(first.credential);
  // The grant is kept, but no session is admitted while its project list cannot be enforced.
  expect(() => restarted.authenticate(first.credential)).toThrow("OWNER_CREDENTIAL_DENIED");
  expect(store.count()).toBe(2);
  const bytes = readFileSync(path.join(f.home, "client-pairings.v1.sqlite"));
  expect(bytes.includes(Buffer.from(f.code))).toBe(false);
  expect(bytes.includes(Buffer.from(first.credential))).toBe(false);
});

test("fresh identity proof and TeamPromotionGuard are required before review enrollment", () => {
  const f = fixture();
  f.pairing.provision(f.envelope, ["demo"]);
  expect(() => f.access.enroll(f.code, {} as never)).toThrow("PAIRING_IDENTITY_REQUIRED");
  expect(() => f.access.enroll(f.code, verifiedTestIdentity("other"))).toThrow(
    "PAIRING_IDENTITY_DENIED",
  );
  f.access.setTeamGuard({
    assertNotTeamIdentity: () => {
      throw new Error("TEAM_PROMOTION_DENIED");
    },
  });
  expect(() => enroll(f.access, f.code)).toThrow("TEAM_PROMOTION_DENIED");
  expect(f.store.count()).toBe(0);
  f.access.setTeamGuard(null);
  expect(enroll(f.access, f.code).developer?.projectIds).toEqual(["demo"]);
});

test("owner wrapping, malformed/unknown review codes and ordinary persistent options cannot escalate access", () => {
  const f = fixture();
  f.pairing.provision(f.envelope, ["demo"]);
  expect(() => f.access.enrollOwner(f.code, verifiedTestIdentity(f.code))).toThrow(
    "OWNER_INVITATION_DENIED",
  );
  for (const code of [
    REVIEWER_CODE_PREFIX + "x",
    REVIEWER_CODE_PREFIX + randomBytes(32).toString("base64url"),
  ])
    expect(() => enroll(f.access, code)).toThrow("REVIEWER_PAIRING_DENIED");
  // The Developer invitation issuer is retired (ADR-0146); the Reviewer code is the only
  // project-scoped enrollment left.
  expect("approveDeveloper" in f.access).toBe(false);
  expect(() =>
    f.access.approve({ permissions: [...OWNER_PERMISSIONS], persistent: true }),
  ).toThrow();
  expect(f.store.count()).toBe(0);
});

test("ordinary individual revoke stays effective while the reusable QR creates a new independent device grant", () => {
  const f = fixture();
  f.pairing.provision(f.envelope, ["demo"]);
  const key = createSigningIdentity();
  const first = enroll(f.access, f.code, key);
  f.access.revoke(first.principalId);
  const second = enroll(f.access, f.code, key);
  expect(() => f.access.authenticate(first.credential)).toThrow("OWNER_CREDENTIAL_DENIED");
  expect(() => f.access.authenticate(second.credential)).toThrow("OWNER_CREDENTIAL_DENIED");
  expect(f.access.list().map((principal) => principal.id)).toEqual([second.principalId]);
  expect(f.store.count()).toBe(1);
});

test("offline policy revocation atomically tombstones the code and every child, retaining unrelated authority after restart", () => {
  const f = fixture();
  f.pairing.provision(f.envelope, ["demo"]);
  const first = enroll(f.access, f.code),
    second = enroll(f.access, f.code);
  const ordinary = enroll(f.access, f.access.approve({ permissions: [...OWNER_PERMISSIONS] }).code);
  expect(f.pairing.revoke(f.policy.policyId)).toBe(2);
  expect(f.pairing.revoke(f.policy.policyId)).toBe(0);
  f.store.close();
  const store = new PairingSnapshot(f.home);
  const pairing = new ReviewerPairing(store, host, verifier);
  const access = new RemoteAccess(store, vi.fn(), pairing);
  for (const credential of [first.credential, second.credential])
    expect(() => access.authenticate(credential)).toThrow("OWNER_CREDENTIAL_DENIED");
  expect(() => enroll(access, f.code)).toThrow("REVIEWER_PAIRING_DENIED");
  expect(() => pairing.provision(f.envelope, ["demo"])).toThrow("REVIEWER_PAIRING_DENIED");
  expect(access.authenticate(ordinary.credential).principalId).toBe(ordinary.principalId);
});

test("the existing pairing cap rolls back review provenance without disabling the reusable code", () => {
  const f = fixture();
  f.pairing.provision(f.envelope, ["demo"]);
  const key = createSigningIdentity();
  for (let i = 0; i < 20; i++) enroll(f.access, f.code);
  expect(() => enroll(f.access, f.code, key)).toThrow("PAIRING_LIMIT_REACHED");
  expect(pairingTestSql(f.home, "SELECT count(*) AS n FROM lyre_reviewer_grants_v1")?.n).toBe(20);
  f.access.revoke(f.access.list()[0]!.id);
  expect(enroll(f.access, f.code, key).developer?.projectIds).toEqual(["demo"]);
});

test("failed commit rolls back both the review grant and provenance; a fresh handle can retry", () => {
  let fail = false;
  const f = fixture({
    beforeCommit: () => {
      if (fail) throw new Error("fixture commit failure");
    },
  });
  f.pairing.provision(f.envelope, ["demo"]);
  fail = true;
  expect(() => enroll(f.access, f.code)).toThrow("PAIRING_STORAGE_REPAIR_REQUIRED");
  f.store.close();
  const store = new PairingSnapshot(f.home);
  expect(store.count()).toBe(0);
  expect(pairingTestSql(f.home, "SELECT count(*) AS n FROM lyre_reviewer_grants_v1")?.n).toBe(0);
  const access = new RemoteAccess(store, vi.fn(), new ReviewerPairing(store, host, verifier));
  expect(enroll(access, f.code).developer?.projectIds).toEqual(["demo"]);
});

test("repeated same-device enrollment refuses the grant-row cap without poisoning existing pairing authority", () => {
  const f = fixture();
  f.pairing.provision(f.envelope, ["demo"]);
  const identity = createSigningIdentity();
  const first = enroll(f.access, f.code, identity);
  f.store.transaction((state) => {
    const template = state.owners[0]!;
    for (let i = state.owners.length; i < 256; i++) {
      const id = randomUUID();
      state.owners.push({ ...template, id, label: "bounded synthetic fixture" });
      state.links.push({ family: "owner", grantId: id, publicKey: identity.publicKey });
    }
  });
  expect(() => enroll(f.access, f.code, identity)).toThrow("REVIEWER_PAIRING_LIMIT_REACHED");
  expect(pairingTestSql(f.home, "SELECT count(*) AS n FROM lyre_reviewer_grants_v1")?.n).toBe(1);
  expect(f.store.read().owners[0]).toMatchObject({ id: first.principalId, revoked: false });
  expect(f.store.read().owners).toHaveLength(256);
  // Denial is recoverable: even a normal management mutation still commits.
  f.access.markSeen(first.principalId);
  expect(f.store.read().owners[0]?.lastSeenAt).toEqual(expect.any(Number));
});

test("a second authority handle sees the policy tombstone before granting and cannot resurrect it", () => {
  const f = fixture();
  f.pairing.provision(f.envelope, ["demo"]);
  const secondStore = new PairingSnapshot(f.home);
  const other = new ReviewerPairing(secondStore, host, verifier);
  const access = new RemoteAccess(secondStore, vi.fn(), other);
  enroll(access, f.code);
  f.pairing.revoke(f.policy.policyId);
  expect(() => enroll(access, f.code)).toThrow("REVIEWER_PAIRING_DENIED");
});

test("old-format snapshot writes preserve provenance and durable revocation without new snapshot fields", () => {
  const f = fixture();
  f.pairing.provision(f.envelope, ["demo"]);
  const grant = enroll(f.access, f.code);
  const oldSnapshot = new PairingSnapshot(f.home);
  expect(Object.keys(oldSnapshot.read()).sort()).toEqual([
    "generation",
    "links",
    "owners",
    "previews",
    "version",
  ]);
  oldSnapshot.transaction((state) => {
    state.owners[0]!.label = "Legacy rename";
  });
  expect(f.pairing.revoke(f.policy.policyId)).toBe(1);
  expect(() => f.access.authenticate(grant.credential)).toThrow("OWNER_CREDENTIAL_DENIED");
});

test("damaged/withdrawn signed policy denies reconnect and startup reconciliation uses existing revocation owner", () => {
  const f = fixture();
  f.pairing.provision(f.envelope, ["demo"]);
  const grant = enroll(f.access, f.code);
  pairingTestSql(f.home, "UPDATE lyre_reviewer_policies_v1 SET envelope=?", "{}");
  expect(() => f.access.authenticate(grant.credential)).toThrow("OWNER_CREDENTIAL_DENIED");
  const revoked = vi.fn((id: string) => f.access.revoke(id));
  f.pairing.reconcile(revoked);
  expect(revoked).toHaveBeenCalledWith(grant.principalId);
  expect(f.store.read().owners[0]?.revoked).toBe(true);
});

test("policy storage and grant limits stay bounded and denied mutations leave ordinary pairing available", () => {
  const f = fixture();
  for (let i = 0; i < 32; i++) {
    const policy = {
      ...f.policy,
      policyId: randomUUID(),
      codeHash: createHash("sha256").update(String(i)).digest("hex"),
    };
    f.pairing.provision(
      {
        policy,
        signature: sign(null, reviewerPolicyMessage(policy), authority.privateKey).toString(
          "base64",
        ),
      },
      ["demo"],
    );
  }
  expect(() => f.pairing.provision(f.envelope, ["demo"])).toThrow("REVIEWER_PAIRING_LIMIT_REACHED");
  expect(
    enroll(f.access, f.access.approve({ permissions: [...OWNER_PERMISSIONS] }).code).developer,
  ).toBeUndefined();
});

test("the Developer invitation wire still enrolls, and the grant is refused a session", async () => {
  const f = fixture();
  f.pairing.provision(f.envelope, ["demo"]);
  DeveloperInvitationSchema.parse({
    kind: "amble-developer-v1",
    code: f.code,
    projectIds: ["demo"],
    offer: { ...host, relayEndpoint: "relay.example.test:443", relayUseTls: true },
  });
  const revoked = vi.fn();
  const admission = new RemoteOwnerAdmission(
    f.store,
    host.serverId,
    revoked,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    f.pairing,
  );
  const socket = Object.assign(new EventEmitter(), {
    send: vi.fn(async (_data: string) => {}),
    close: vi.fn(),
  });
  const client = createSigningIdentity();
  try {
    admission.attach(socket, vi.fn(), vi.fn());
    socket.emit(
      "message",
      JSON.stringify({
        type: "lyre.identity.challenge",
        operation: "owner.enroll",
        authorityDigest: identityAuthorityDigest(f.code),
        publicKey: client.publicKey,
      }),
    );
    await vi.waitFor(() => expect(socket.send).toHaveBeenCalledTimes(1));
    const challenge = JSON.parse(socket.send.mock.calls[0]![0]);
    socket.emit(
      "message",
      JSON.stringify({
        type: "lyre.owner.enroll",
        code: f.code,
        identity: { signature: signClientIdentity(client.seed, challenge) },
      }),
    );
    await vi.waitFor(() => expect(socket.send).toHaveBeenCalledTimes(2));
    const grant = JSON.parse(socket.send.mock.calls[1]![0]);
    expect(grant.developer.projectIds).toEqual(["demo"]);
    socket.emit("close");
    const connected = Object.assign(new EventEmitter(), {
      send: vi.fn(async (_data: string) => {}),
      close: vi.fn(),
    });
    const accept = vi.fn(async () => {});
    admission.attach(connected, accept, vi.fn());
    connected.emit(
      "message",
      JSON.stringify({ type: "lyre.owner.admit", credential: grant.credential }),
    );
    await vi.waitFor(() => expect(connected.close).toHaveBeenCalled());
    expect(accept).not.toHaveBeenCalled();
    expect(connected.close.mock.calls[0]![0]).toBe(4003);
    admission.access.revoke(grant.principalId);
    expect(revoked).toHaveBeenCalledWith(grant.principalId);
    connected.emit("close");
  } finally {
    socket.emit("close");
    admission.close();
  }
});

// Interoperability: v0.2.0 (f1f5ef9faf) issues `amble-review-v1.<43>`; a build before the rename issued
// `lyre-review-v1.<43>`. Both pin the sha256 of the whole code in the signed policy. The vectors are
// computed here, not with the code under test.
const LEGACY_CODE = "lyre-review-v1." + "A".repeat(43);
const RENAMED_CODE = "amble-review-v1." + "A".repeat(43);
const legacyHash = (code: string) =>
  createHash("sha256").update(`lyre.reviewer-pairing.code.v1\0${code}`).digest("hex");

test("reviewer codes from v0.2.0 and from before the rename hash to the value pinned in its signed policy", () => {
  expect(REVIEWER_CODE_PREFIX).toBe("amble-review-v1.");
  expect(reviewerCodeHash(LEGACY_CODE)).toBe(legacyHash(LEGACY_CODE));
  expect(reviewerCodeHash(RENAMED_CODE)).toBe(legacyHash(RENAMED_CODE));
  expect(reviewerCodeHash(LEGACY_CODE)).not.toBe(reviewerCodeHash(RENAMED_CODE));
  for (const bad of [
    "lyre-review-v1." + "A".repeat(42),
    "amble-review-v1." + "A".repeat(44),
    "other-review-v1." + "A".repeat(43),
  ])
    expect(() => reviewerCodeHash(bad)).toThrow("REVIEWER_PAIRING_DENIED");
});

test.each(["lyre-review-v1.", "amble-review-v1."])(
  "a Developer device enrolls with a %s code through the signed policy",
  (prefix) => {
    const f = fixture({}, prefix);
    f.pairing.provision(f.envelope, ["demo"]);
    expect(enroll(f.access, f.code).developer?.projectIds).toEqual(["demo"]);
  },
);
