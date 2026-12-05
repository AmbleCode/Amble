import { expect, test, vi } from "vitest";
import {
  createSigningIdentity,
  identityAuthorityDigest,
  performIdentityOperation,
  verifyClientIdentity,
  secureDesktopPossessionMessage,
} from "./client-identity.js";

const CHALLENGE = "A".repeat(43) + "=";

function exchangeSequence(challenge: unknown, result: unknown) {
  let calls = 0;
  return async () => (calls++ === 0 ? challenge : result);
}

function challengeFor(publicKey: string, authority: string) {
  return {
    type: "lyre.identity.challenge",
    operation: "owner.enroll",
    authorityDigest: identityAuthorityDigest(authority),
    publicKey,
    host: "host",
    challenge: CHALLENGE,
  };
}

function enroll(identity: { seed: string; publicKey: string }, exchange: () => Promise<unknown>) {
  return performIdentityOperation(exchange, identity, "host", "owner.enroll", "123456", {
    type: "lyre.owner.enroll",
    code: "123456",
  });
}

test("a bounded identity denial is thrown with the host verdict", async () => {
  const identity = createSigningIdentity();
  await expect(
    enroll(
      identity,
      exchangeSequence(challengeFor(identity.publicKey, "123456"), {
        type: "lyre.identity.denied",
        code: "OWNER_INVITATION_DENIED",
      }),
    ),
  ).rejects.toThrow("OWNER_INVITATION_DENIED");
});

test("a denied envelope with an unrecognised code fails closed", async () => {
  const identity = createSigningIdentity();
  await expect(
    enroll(
      identity,
      exchangeSequence(challengeFor(identity.publicKey, "123456"), {
        type: "lyre.identity.denied",
        code: "not-bounded",
      }),
    ),
  ).rejects.toThrow("OWNER_ADMISSION_DENIED");
});

test("a valid enrollment result still resolves", async () => {
  const identity = createSigningIdentity();
  const result = {
    principalId: "principal",
    label: "Desktop",
    permissions: ["daemon.read"],
    credential: "credential",
  };
  await expect(
    enroll(identity, exchangeSequence(challengeFor(identity.publicKey, "123456"), result)),
  ).resolves.toEqual(result);
});

test("a link operation accepts a non-linked result only when told to expect it", async () => {
  const identity = createSigningIdentity();
  const link = (expectLinked: boolean) =>
    performIdentityOperation(
      exchangeSequence(
        { ...challengeFor(identity.publicKey, "credential"), operation: "preview.link" },
        { type: "lyre.preview.associated", appId: "app" },
      ),
      identity,
      "host",
      "preview.link",
      "credential",
      { type: "lyre.preview.associate" },
      { expectLinked },
    );
  await expect(link(true)).rejects.toThrow("PAIRING_IDENTITY_DENIED");
  await expect(link(false)).resolves.toEqual({ type: "lyre.preview.associated", appId: "app" });
});

test("an owner enrollment signs the full transcript and proves possession", async () => {
  const identity = createSigningIdentity();
  const authority = "123456";
  const nonce = Buffer.from(Array<number>(32).fill(2)).toString("base64");
  const workerIdentity = Buffer.from([4, ...Array<number>(64).fill(8)]).toString("base64");
  const ownerSid = "S-1-5-21-100-200-300-1001";
  const key = {
    version: 1,
    keyId: "0f7c8d3a-5b2e-4c19-9a83-2e6f1d4b7c50",
    algorithm: "p256",
    publicKey: Buffer.from([4, ...Array<number>(64).fill(7)]).toString("base64"),
    presence: "per-use-biometric",
    keyProtection: "platform-keystore",
    attestation: "none",
  };
  const enrollment = {
    deviceId: "owner-phone",
    label: "Owner iPhone",
    mode: "control" as const,
    key,
  };
  const possessionSignature = Buffer.from(Array<number>(64).fill(2)).toString("base64");
  const signPossession = vi.fn(() => possessionSignature);
  let posted: unknown;
  let calls = 0;
  const exchange = async (input: unknown) => {
    calls += 1;
    if (calls === 1)
      return {
        ...challengeFor(identity.publicKey, authority),
        secureDesktopEnrollment: enrollment,
        secureDesktopNonce: nonce,
        secureDesktopWorkerIdentity: workerIdentity,
        secureDesktopOwnerSid: ownerSid,
      };
    posted = input;
    return { principalId: "p", label: "Owner", permissions: [], credential: "c" };
  };

  await performIdentityOperation(
    exchange,
    identity,
    "host",
    "owner.enroll",
    authority,
    { type: "lyre.owner.enroll", code: authority },
    { secureDesktop: { enrollment, signPossession } },
  );

  const expectedMessage = secureDesktopPossessionMessage({
    enrollNonce: nonce,
    workerIdentityPub: workerIdentity,
    keyId: key.keyId,
    version: key.version,
    algorithm: key.algorithm,
    publicKey: key.publicKey,
    presence: key.presence,
    keyProtection: key.keyProtection,
    attestation: key.attestation,
    attestationChain: undefined,
    mode: enrollment.mode,
    ownerSid,
    label: enrollment.label,
    deviceId: enrollment.deviceId,
  });
  expect(signPossession).toHaveBeenCalledWith(expectedMessage);
  expect(posted).toMatchObject({ secureDesktopPossession: { signature: possessionSignature } });
  const signed = (posted as { identity: { signature: string } }).identity.signature;
  const context = {
    ...challengeFor(identity.publicKey, authority),
    secureDesktopEnrollment: enrollment,
    secureDesktopNonce: nonce,
    secureDesktopWorkerIdentity: workerIdentity,
    secureDesktopOwnerSid: ownerSid,
  };
  expect(verifyClientIdentity(context, signed)).toBe(true);
  // Flipping mode after signing invalidates the identity proof.
  expect(
    verifyClientIdentity(
      { ...context, secureDesktopEnrollment: { ...enrollment, mode: "view" } },
      signed,
    ),
  ).toBe(false);
});
