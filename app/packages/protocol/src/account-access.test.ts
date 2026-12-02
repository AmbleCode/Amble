import { expect, test } from "vitest";
import {
  AccountHostBindingContextSchema,
  AccountHostBindingStatusSchema,
  AccountHostBindingBindRequestSchema,
  AccountHostChallengeRequestSchema,
  AccountHostProofVerifiedSchema,
} from "./account-access.js";

const context = {
  purpose: "local-host-owner-binding",
  hostId: "host-1",
  daemonPublicKeyB64: "A".repeat(43) + "=",
  challenge: "a".repeat(64),
};

test("host proof context rejects noncanonical keys and caller-selected authority", () => {
  expect(AccountHostBindingContextSchema.parse(context)).toEqual(context);
  for (const extra of [
    { purpose: "billing" },
    { hostId: "host/other" },
    { challenge: "A".repeat(64) },
    { daemonPublicKeyB64: "A".repeat(42) + "B=" },
    { daemonPublicKeyB64: "A".repeat(44) },
    { ownerAccountId: "another-account" },
    { role: "owner" },
    { accessToken: "secret" },
  ])
    expect(AccountHostBindingContextSchema.safeParse({ ...context, ...extra }).success).toBe(false);
  expect(AccountHostChallengeRequestSchema.safeParse({ hostId: "caller-host" }).success).toBe(
    false,
  );
  expect(
    AccountHostBindingBindRequestSchema.safeParse({
      context,
      proof: "b".repeat(64),
      userId: "caller",
    }).success,
  ).toBe(false);
});

test("verified proof requires account, session and valid expiry; public status carries no proof", () => {
  const verified = {
    ...context,
    userId: "11111111-1111-4111-8111-111111111111",
    sessionId: "22222222-2222-4222-8222-222222222222",
    expiresAt: "2026-09-12T20:00:00+00:00",
  };
  expect(AccountHostProofVerifiedSchema.parse(verified)).toEqual(verified);
  for (const extra of [
    { userId: "" },
    { sessionId: undefined },
    { expiresAt: "tomorrow" },
    { token: "secret" },
  ])
    expect(AccountHostProofVerifiedSchema.safeParse({ ...verified, ...extra }).success).toBe(false);
  expect(
    AccountHostBindingStatusSchema.parse({
      phase: "bound",
      hostId: context.hostId,
      expiresAt: verified.expiresAt,
    }),
  ).toMatchObject({ phase: "bound" });
  for (const value of [
    { phase: "bound", hostId: "host-1" },
    { phase: "unbound", hostId: "host-1", expiresAt: verified.expiresAt },
    { phase: "bound", hostId: "host-1", expiresAt: verified.expiresAt, proof: "b".repeat(64) },
  ])
    expect(AccountHostBindingStatusSchema.safeParse(value).success).toBe(false);
});
