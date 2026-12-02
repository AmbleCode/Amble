import { expect, test } from "vitest";
import {
  createSigningIdentity,
  identityAuthorityDigest,
  signClientIdentity,
} from "@getpaseo/relay/e2ee";
import { IdentityProofSession } from "./proof.js";
test("identity proof rejects cross-channel replay, same-channel reuse, authority substitution and expiration", () => {
  const key = createSigningIdentity();
  let now = 0;
  const request = {
    type: "lyre.identity.challenge",
    operation: "owner.enroll",
    authorityDigest: identityAuthorityDigest("approval"),
    publicKey: key.publicKey,
  };
  const first = new IdentityProofSession("host", () => now),
    second = new IdentityProofSession("host", () => now);
  const challenge = first.issue(request, "owner"),
    proof = { signature: signClientIdentity(key.seed, challenge) };
  second.issue(request, "owner");
  expect(() => second.consume("owner.enroll", "approval", proof)).toThrow(
    "PAIRING_IDENTITY_DENIED",
  );
  expect(first.consume("owner.enroll", "approval", proof).publicKey).toBe(key.publicKey);
  expect(() => first.consume("owner.enroll", "approval", proof)).toThrow("PAIRING_IDENTITY_DENIED");
  const substitution = new IdentityProofSession("host", () => now);
  const other = substitution.issue(request, "owner");
  expect(() =>
    substitution.consume("owner.enroll", "another", {
      signature: signClientIdentity(key.seed, other),
    }),
  ).toThrow();
  const expired = new IdentityProofSession("host", () => now),
    old = expired.issue(request, "owner");
  now = 5000;
  expect(() =>
    expired.consume("owner.enroll", "approval", { signature: signClientIdentity(key.seed, old) }),
  ).toThrow();
});
