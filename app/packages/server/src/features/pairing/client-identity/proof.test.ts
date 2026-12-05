import { expect, test } from "vitest";
import { generateKeyPairSync, sign } from "node:crypto";
import {
  createSigningIdentity,
  identityAuthorityDigest,
  secureDesktopPossessionMessage,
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

test("owner enrollment verifies the device key's possession proof over the signed descriptor", () => {
  const identity = createSigningIdentity();
  const authority = "approval";
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const point = Buffer.from(publicKey.export({ format: "der", type: "spki" })).subarray(-65);
  const secureDesktopKey = {
    version: 1 as const,
    keyId: "0f7c8d3a-5b2e-4c19-9a83-2e6f1d4b7c50",
    algorithm: "p256" as const,
    publicKey: point.toString("base64"),
    presence: "per-use-biometric" as const,
    keyProtection: "platform-keystore" as const,
    attestation: "none" as const,
  };
  const secureDesktopEnrollment = {
    deviceId: "owner-phone",
    label: "Owner iPhone",
    mode: "control" as const,
    key: secureDesktopKey,
  };
  const workerIdentityPub = point.toString("base64");
  const ownerSid = "S-1-5-21-100-200-300-1001";
  const request = {
    type: "lyre.identity.challenge",
    operation: "owner.enroll",
    authorityDigest: identityAuthorityDigest(authority),
    publicKey: identity.publicKey,
    secureDesktopEnrollment,
  };
  const session = new IdentityProofSession("host", Date.now, {
    workerIdentityPub,
    ownerSid,
  });
  const challenge = session.issue(request, "owner");
  expect(challenge.secureDesktopNonce).toMatch(/^[A-Za-z0-9+/]{43}=$/);
  const data = secureDesktopPossessionMessage({
    enrollNonce: challenge.secureDesktopNonce!,
    workerIdentityPub,
    keyId: secureDesktopKey.keyId,
    version: secureDesktopKey.version,
    algorithm: secureDesktopKey.algorithm,
    publicKey: secureDesktopKey.publicKey,
    presence: secureDesktopKey.presence,
    keyProtection: secureDesktopKey.keyProtection,
    attestation: secureDesktopKey.attestation,
    attestationChain: undefined,
    mode: "control",
    ownerSid,
    label: secureDesktopEnrollment.label,
    deviceId: secureDesktopEnrollment.deviceId,
  });
  const possession = sign("sha256", data, { key: privateKey, dsaEncoding: "ieee-p1363" });
  const proof = {
    signature: signClientIdentity(identity.seed, challenge),
    secureDesktopPossession: { signature: possession.toString("base64") },
  };
  expect(session.consume("owner.enroll", authority, proof).publicKey).toBe(identity.publicKey);

  const missing = new IdentityProofSession("host");
  const missingChallenge = missing.issue(request, "owner");
  expect(() =>
    missing.consume("owner.enroll", authority, {
      signature: signClientIdentity(identity.seed, missingChallenge),
    }),
  ).toThrow("PAIRING_IDENTITY_DENIED");

  const tampered = new IdentityProofSession("host");
  const tamperedChallenge = tampered.issue(request, "owner");
  const wrong = sign("sha256", Buffer.from("not the transcript"), {
    key: privateKey,
    dsaEncoding: "ieee-p1363",
  });
  expect(() =>
    tampered.consume("owner.enroll", authority, {
      signature: signClientIdentity(identity.seed, tamperedChallenge),
      secureDesktopPossession: { signature: wrong.toString("base64") },
    }),
  ).toThrow("PAIRING_IDENTITY_DENIED");
});
