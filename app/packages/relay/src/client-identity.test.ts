import { expect, test } from "vitest";
import {
  createSigningIdentity,
  identityAuthorityDigest,
  performIdentityOperation,
} from "./client-identity.js";

const CHALLENGE = "A".repeat(43) + "=";

function exchangeSequence(challenge: unknown, result: unknown) {
  let calls = 0;
  return async () => (calls++ === 0 ? challenge : result);
}

function challengeFor(publicKey: string, authority: string) {
  return {
    type: "amble.identity.challenge",
    operation: "owner.enroll",
    authorityDigest: identityAuthorityDigest(authority),
    publicKey,
    host: "host",
    challenge: CHALLENGE,
  };
}

function enroll(identity: { seed: string; publicKey: string }, exchange: () => Promise<unknown>) {
  return performIdentityOperation(exchange, identity, "host", "owner.enroll", "123456", {
    type: "amble.owner.enroll",
    code: "123456",
  });
}

test("a bounded identity denial is thrown with the host verdict", async () => {
  const identity = createSigningIdentity();
  await expect(
    enroll(
      identity,
      exchangeSequence(challengeFor(identity.publicKey, "123456"), {
        type: "amble.identity.denied",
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
        type: "amble.identity.denied",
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
        { type: "amble.preview.associated", appId: "app" },
      ),
      identity,
      "host",
      "preview.link",
      "credential",
      { type: "amble.preview.associate" },
      { expectLinked },
    );
  await expect(link(true)).rejects.toThrow("PAIRING_IDENTITY_DENIED");
  await expect(link(false)).resolves.toEqual({ type: "amble.preview.associated", appId: "app" });
});
