// Store and reviewer-host variant only (branch release/v0.2.3-store). It reverts 0f9d66b784, which
// refused every Reviewer session. This file checks what the variant must still do for the app-store
// review computer, and records what it cannot do yet: limit a Reviewer to its project list.
// Fixture keys and codes are made for these tests. No real invitation or credential is involved.
import { generateKeyPairSync, randomBytes, randomUUID, sign } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createSigningIdentity } from "@getpaseo/relay/e2ee";
import { DEVELOPER_PERMISSIONS } from "@getpaseo/protocol/developer-access";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
  seedLegacyDeveloper,
  verifiedTestIdentity,
} from "../client-identity/testing.js";
import { RemoteAccess } from "../../remote-routes/remote-access/access.js";
import {
  REVIEWER_CODE_PREFIX,
  ReviewerPairing,
  createReviewerVerifier,
  reviewerCodeHash,
  reviewerPolicyMessage,
  type ReviewerPolicy,
} from "./index.js";

const authority = generateKeyPairSync("ed25519");
const verifier = createReviewerVerifier(
  authority.publicKey.export({ type: "spki", format: "pem" }).toString(),
);
const host = { serverId: "review-host", daemonPublicKeyB64: randomBytes(32).toString("base64") };
const homes: string[] = [];

function reviewerFixture(projectIds = ["listed"]) {
  const home = mkdtempSync(path.join(tmpdir(), "amble-store-reviewer-"));
  homes.push(home);
  const store = new PairingSnapshot(home);
  const code = REVIEWER_CODE_PREFIX + randomBytes(32).toString("base64url");
  const policy: ReviewerPolicy = {
    v: 1,
    policyId: randomUUID(),
    ...host,
    codeHash: reviewerCodeHash(code),
    label: "Review device",
    projectIds,
    confirmHostExecution: true,
  };
  const pairing = new ReviewerPairing(store, host, verifier);
  pairing.provision(
    {
      policy,
      signature: sign(null, reviewerPolicyMessage(policy), authority.privateKey).toString("base64"),
    },
    projectIds,
  );
  const access = new RemoteAccess(store, vi.fn(), pairing);
  return { home, store, code, access };
}

afterEach(() => {
  closeTestSnapshots();
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

describe("store variant: a Reviewer code enrolls and connects", () => {
  test("a Reviewer code enrolls, and its credential is admitted with the grant's project list", () => {
    const f = reviewerFixture(["listed"]);
    const grant = f.access.enroll(
      f.code,
      verifiedTestIdentity(f.code, "owner.enroll", createSigningIdentity()),
    );
    expect(grant.permissions).toEqual([...DEVELOPER_PERMISSIONS]);
    // A direct build refuses this admission with OWNER_CREDENTIAL_DENIED; the store variant admits it.
    const admission = f.access.authenticate(grant.credential);
    expect(admission.principalId).toBe(grant.principalId);
    expect(admission.permissions).toEqual([...DEVELOPER_PERMISSIONS]);
    expect(admission.developer?.projectIds).toEqual(["listed"]);
    // A live session is revalidated the same way and stays admitted.
    expect(f.access.requirePrincipal(grant.principalId).developer?.projectIds).toEqual(["listed"]);
  });

  test("a Reviewer is never an account manager and revoking its device ends the grant", () => {
    const f = reviewerFixture();
    const grant = f.access.enroll(
      f.code,
      verifiedTestIdentity(f.code, "owner.enroll", createSigningIdentity()),
    );
    expect(() => f.access.requireAccountManager(grant.credential)).toThrow("OWNER_ACCOUNT_DENIED");
    f.access.revoke(grant.principalId);
    expect(() => f.access.authenticate(grant.credential)).toThrow("OWNER_CREDENTIAL_DENIED");
  });

  test("a wrong or unprovisioned code does not enroll", () => {
    const f = reviewerFixture();
    const other = REVIEWER_CODE_PREFIX + randomBytes(32).toString("base64url");
    expect(() =>
      f.access.enroll(other, verifiedTestIdentity(other, "owner.enroll", createSigningIdentity())),
    ).toThrow();
  });
});

describe("store variant: Owner and Viewer admissions are unchanged", () => {
  test("an Owner invitation still enrolls and is admitted with owner permissions and no project list", () => {
    const home = mkdtempSync(path.join(tmpdir(), "amble-store-owner-"));
    homes.push(home);
    const access = new RemoteAccess(new PairingSnapshot(home), vi.fn());
    const invitation = access.approve({ permissions: [...OWNER_PERMISSIONS] });
    const enrolled = enrollTest(access, invitation.code, "Pixel 10");
    const admission = access.authenticate(enrolled.credential);
    expect(admission.principalId).toBe(enrolled.principalId);
    expect([...admission.permissions].sort()).toEqual([...OWNER_PERMISSIONS].sort());
    expect(admission.developer).toBeUndefined();
    expect(admission.viewer).toBeUndefined();
  });

  test("a stored Developer record is still read as a Viewer with no permissions", () => {
    const home = mkdtempSync(path.join(tmpdir(), "amble-store-viewer-"));
    homes.push(home);
    const store = new PairingSnapshot(home);
    const legacy = seedLegacyDeveloper(store);
    const access = new RemoteAccess(store, vi.fn());
    expect(access.authenticate(legacy.credential)).toEqual({
      principalId: legacy.principalId,
      permissions: [],
      viewer: true,
    });
  });
});

// The project-list limit itself is tested in server/session.test.ts as test.fails: it reports the
// gap that this variant carries, and starts failing (so it gets noticed) once the session host
// enforces the list.
