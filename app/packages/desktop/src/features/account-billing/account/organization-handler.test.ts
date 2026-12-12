import { expect, test, vi } from "vitest";
import { createOrganizationHandler } from "./organization-handler.js";

const userId = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const identity = {
  userId,
  generation: 1,
  accessToken: "fixture-private",
  signal: new AbortController().signal,
};
const request = { userId, command: { kind: "list" as const, orgId: null } };
const reply = { userId, organizations: [], organization: null };
const allowed = { trusted: () => true, identity: () => identity, current: () => true };

test("an untrusted frame reaches neither the account nor the service", async () => {
  const read = vi.fn();
  const exchange = vi.fn();
  const handle = createOrganizationHandler({
    trusted: () => false,
    identity: read,
    current: () => true,
    exchange,
  });
  await expect(handle({}, request)).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(read).not.toHaveBeenCalled();
  expect(exchange).not.toHaveBeenCalled();
});

test("signed-out, stale, retired and mismatched accounts never dispatch", async () => {
  const exchange = vi.fn();
  for (const [bound, current, input] of [
    [null, true, request],
    [identity, false, request],
    [{ ...identity, signal: AbortSignal.abort() }, true, request],
    [identity, true, { ...request, userId: other }],
  ] as const) {
    const handle = createOrganizationHandler({
      trusted: () => true,
      identity: () => bound,
      current: () => current,
      exchange,
    });
    await expect(handle({}, input)).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  }
  expect(exchange).not.toHaveBeenCalled();
});

test("renderer input cannot carry a credential", async () => {
  const exchange = vi.fn();
  const handle = createOrganizationHandler({ ...allowed, exchange });
  await expect(handle({}, { ...request, accessToken: "no" })).rejects.toThrow("ORG_INVALID");
  expect(exchange).not.toHaveBeenCalled();
});

test("an absent service is unavailable and replies expose no credential", async () => {
  await expect(
    createOrganizationHandler({ ...allowed, exchange: null })({}, request),
  ).rejects.toThrow("ORG_UNAVAILABLE");
  const result = await createOrganizationHandler({ ...allowed, exchange: async () => reply })(
    {},
    request,
  );
  expect(JSON.stringify(result)).not.toContain(identity.accessToken);
});

test.each(["success", "failure"])("an account switch discards a late %s", async (outcome) => {
  let current = true;
  const handle = createOrganizationHandler({
    ...allowed,
    current: () => current,
    exchange: async () => {
      current = false;
      if (outcome === "failure") throw new Error("ORG_SEATS_FULL");
      return reply;
    },
  });
  await expect(handle({}, request)).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
});

test("another account's reply and service details stay behind", async () => {
  await expect(
    createOrganizationHandler({
      ...allowed,
      exchange: async () => ({ ...reply, userId: other }),
    })({}, request),
  ).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  const error = await createOrganizationHandler({
    ...allowed,
    exchange: async () => {
      throw new Error("private backend detail", { cause: identity });
    },
  })({}, request).catch((cause: unknown) => cause);
  expect((error as Error).message).toBe("ORG_UNAVAILABLE");
  expect((error as Error).cause).toBeUndefined();
});
