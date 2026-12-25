import { expect, test } from "vitest";
import {
  HostDirectoryRegistrationSchema,
  HostDirectoryLocalContextSchema,
  HostDirectoryChallengeSchema,
  HostDirectorySealedPayloadSchema,
  HostDirectoryEntriesSchema,
  HostDirectoryReadRequestSchema,
  HostDirectoryStatusSchema,
} from "./host-directory.js";
const context = {
  purpose: "local-host-owner-binding",
  hostId: "host-1",
  daemonPublicKeyB64: "A".repeat(43) + "=",
  challenge: "a".repeat(64),
};
const offer = {
  serverId: context.hostId,
  daemonPublicKeyB64: context.daemonPublicKeyB64,
  relayEndpoint: "relay.example.test:443",
  relayUseTls: true,
};
const registration = { context, bindingProofHash: "b".repeat(64), offer };
const expiresAt = "2026-09-12T20:00:00Z";
test("directory metadata binds exact host/key and carries no permission, credential or caller account", () => {
  expect(HostDirectoryRegistrationSchema.parse(registration)).toEqual(registration);
  for (const value of [
    { ...registration, role: "owner" },
    { ...registration, userId: "caller" },
    { ...registration, offer: { ...offer, credential: "private" } },
    { ...registration, offer: { ...offer, serverId: "other" } },
    { ...registration, offer: { ...offer, relayEndpoint: "https://user:pass@host/path" } },
  ])
    expect(HostDirectoryRegistrationSchema.safeParse(value).success).toBe(false);
  expect(
    HostDirectoryLocalContextSchema.safeParse({
      ...registration,
      expiresAt,
      proofExpiresAt: "2026-09-12T19:59:59Z",
    }).success,
  ).toBe(false);
});
test("sealed packets are bounded canonical bytes and encrypted fields are exact", () => {
  const packet = {
    challengeId: "c".repeat(64),
    ephemeralPublicKeyB64: context.daemonPublicKeyB64,
    sealedB64: "A".repeat(56),
    expiresAt,
  };
  expect(HostDirectoryChallengeSchema.parse(packet)).toEqual(packet);
  for (const value of [
    { ...packet, sealedB64: "A".repeat(54) + "B=" },
    { ...packet, sealedB64: "A".repeat(4164) },
    { ...packet, sealedB64: "AAAA" },
    { ...packet, response: "d".repeat(64) },
  ])
    expect(HostDirectoryChallengeSchema.safeParse(value).success).toBe(false);
  const payload = {
    purpose: "amble.host-directory.register.v1",
    context,
    bindingProofHash: registration.bindingProofHash,
    offerDigest: "e".repeat(64),
    userId: "11111111-1111-4111-8111-111111111111",
    sessionId: "22222222-2222-4222-8222-222222222222",
    challengeId: packet.challengeId,
    expiresAt,
    response: "d".repeat(64),
  };
  expect(HostDirectorySealedPayloadSchema.parse(payload)).toEqual(payload);
  for (const change of [
    { purpose: "owner.enroll" },
    { accessToken: "private" },
    { sessionId: "" },
    { response: "d".repeat(63) },
  ])
    expect(HostDirectorySealedPayloadSchema.safeParse({ ...payload, ...change }).success).toBe(
      false,
    );
});
test("the offer hostname is an optional display field and older payloads still parse", () => {
  // Backward compatible: an entry published before the name existed has no hostname.
  expect(HostDirectoryRegistrationSchema.parse(registration)).toEqual(registration);
  const named = { ...offer, hostname: "WORKSTN-7K2Q9D4" };
  expect(HostDirectoryRegistrationSchema.parse({ ...registration, offer: named })).toEqual({
    ...registration,
    offer: named,
  });
  const status = {
    phase: "available",
    userId: "11111111-1111-4111-8111-111111111111",
    code: null,
    entries: [{ offer: named, expiresAt }],
  };
  expect(HostDirectoryStatusSchema.parse(status)).toEqual(status);
  for (const hostname of ["", "bad\u0000name", "x".repeat(81), 42]) {
    expect(
      HostDirectoryRegistrationSchema.safeParse({
        ...registration,
        offer: { ...offer, hostname },
      }).success,
    ).toBe(false);
    expect(
      HostDirectoryStatusSchema.safeParse({
        ...status,
        entries: [{ offer: { ...offer, hostname }, expiresAt }],
      }).success,
    ).toBe(false);
  }
  // A hostname is not identity: the removed credential-style extra key still fails.
  expect(
    HostDirectoryRegistrationSchema.safeParse({
      ...registration,
      offer: { ...offer, hostname: "PC", credential: "private" },
    }).success,
  ).toBe(false);
});

test("the offer platform is an optional closed-set display field and older payloads still parse", () => {
  // Backward compatible: an entry published before the platform existed has none.
  expect(HostDirectoryRegistrationSchema.parse(registration)).toEqual(registration);
  for (const platform of ["macos", "windows", "linux"]) {
    const labelled = { ...offer, platform };
    expect(HostDirectoryRegistrationSchema.parse({ ...registration, offer: labelled })).toEqual({
      ...registration,
      offer: labelled,
    });
  }
  const status = {
    phase: "available",
    userId: "11111111-1111-4111-8111-111111111111",
    code: null,
    entries: [{ offer: { ...offer, platform: "macos" }, expiresAt }],
  };
  expect(HostDirectoryStatusSchema.parse(status)).toEqual(status);
  for (const platform of [
    "android",
    "ios",
    "freebsd",
    "unknown",
    "MACOS",
    "mac",
    "",
    "x".repeat(81),
    42,
    null,
    {},
  ]) {
    expect(
      HostDirectoryRegistrationSchema.safeParse({
        ...registration,
        offer: { ...offer, platform },
      }).success,
    ).toBe(false);
    expect(
      HostDirectoryStatusSchema.safeParse({
        ...status,
        entries: [{ offer: { ...offer, platform }, expiresAt }],
      }).success,
    ).toBe(false);
  }
  // A platform is not identity: the removed credential-style extra key still fails.
  expect(
    HostDirectoryRegistrationSchema.safeParse({
      ...registration,
      offer: { ...offer, platform: "macos", credential: "private" },
    }).success,
  ).toBe(false);
});

test("directory lists cannot duplicate a pinned pair or add authority", () => {
  const entry = { offer, leaseId: "f".repeat(64), expiresAt };
  expect(HostDirectoryEntriesSchema.parse({ entries: [entry] })).toEqual({ entries: [entry] });
  for (const entries of [
    [entry, entry],
    [{ ...entry, permissions: ["workspace.write"] }],
    Array.from({ length: 33 }, () => entry),
  ])
    expect(HostDirectoryEntriesSchema.safeParse({ entries }).success).toBe(false);
});

test("client directory requests are read-only and public status omits lease and proof material", () => {
  for (const action of ["status", "refresh"])
    expect(HostDirectoryReadRequestSchema.parse({ action })).toEqual({ action });
  for (const input of [
    { action: "enroll" },
    { action: "refresh", userId: "caller" },
    { action: "refresh", accessToken: "private" },
  ])
    expect(HostDirectoryReadRequestSchema.safeParse(input).success).toBe(false);
  const status = {
    phase: "available",
    userId: "11111111-1111-4111-8111-111111111111",
    code: null,
    entries: [{ offer, expiresAt }],
  };
  expect(HostDirectoryStatusSchema.parse(status)).toEqual(status);
  for (const input of [
    { ...status, accessToken: "private" },
    { ...status, phase: "ready" },
    { ...status, code: "ACCOUNT_AUTH_REQUIRED" },
    { ...status, userId: null },
    { ...status, phase: "signed-out" },
    { ...status, entries: [{ offer, expiresAt, leaseId: "f".repeat(64) }] },
    {
      ...status,
      entries: [
        { offer, expiresAt },
        { offer, expiresAt },
      ],
    },
    {
      ...status,
      entries: Array.from({ length: 33 }, (_, i) => ({
        offer: { ...offer, serverId: `host-${i}` },
        expiresAt,
      })),
    },
  ])
    expect(HostDirectoryStatusSchema.safeParse(input).success).toBe(false);
});
