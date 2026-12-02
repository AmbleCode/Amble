import { expect, test, vi } from "vitest";
import { indexedDB } from "fake-indexeddb";
import { identityRequest } from "./request";
import { verifyClientIdentity, type IdentityContext } from "@getpaseo/relay/e2ee";
test("persisted installation key signs same-channel enrollment and closes on both success and host substitution", async () => {
  vi.stubGlobal("indexedDB", indexedDB);
  const channel = { close: vi.fn() },
    open = vi.fn(async () => channel);
  let challenge: IdentityContext | undefined;
  const exchange = vi.fn(async (_channel, body) => {
    if (body.type === "lyre.identity.challenge") {
      challenge = { ...body, host: "host", challenge: "B".repeat(42) + "A=" };
      return challenge;
    }
    expect(verifyClientIdentity(challenge!, body.identity.signature)).toBe(true);
    expect(body.code).toBe("approval");
    return { credential: "secret" };
  });
  await expect(
    identityRequest(
      "host",
      "owner.enroll",
      "approval",
      { type: "lyre.owner.enroll", code: "approval" },
      open,
      exchange,
    ),
  ).resolves.toEqual({ credential: "secret" });
  expect(open).toHaveBeenCalledOnce();
  expect(channel.close).toHaveBeenCalledOnce();
  const substituted = vi.fn(async (_channel, body) => ({
    ...body,
    host: "another-host",
    challenge: "B".repeat(42) + "A=",
  }));
  await expect(
    identityRequest(
      "host",
      "owner.enroll",
      "approval",
      { type: "lyre.owner.enroll", code: "approval" },
      open,
      substituted,
    ),
  ).rejects.toThrow("PAIRING_IDENTITY_DENIED");
  expect(substituted).toHaveBeenCalledOnce();
  vi.unstubAllGlobals();
});
