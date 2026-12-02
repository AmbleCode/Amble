import { expect, test, vi } from "vitest";
import { createPeopleHandler } from "./teams-people-handler.js";

const userId = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const identity = {
  userId,
  generation: 1,
  accessToken: "fixture-private",
  signal: new AbortController().signal,
};
const request = { userId, command: { kind: "list" as const, teamId: null } };
const reply = { userId, teams: [], board: null, invite: null };

test("untrusted callers cannot read identity or reach parsing/transport", async () => {
  const read = vi.fn();
  const exchange = vi.fn();
  const handle = createPeopleHandler({
    trusted: () => false,
    identity: read,
    current: () => true,
    exchange,
  });
  await expect(handle({}, null)).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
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
    const handle = createPeopleHandler({
      trusted: () => true,
      identity: () => bound,
      current: () => current,
      exchange,
    });
    await expect(handle({}, input)).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  }
  expect(exchange).not.toHaveBeenCalled();
});

test("malformed or credential-bearing input is rejected before transport", async () => {
  const exchange = vi.fn();
  const handle = createPeopleHandler({
    trusted: () => true,
    identity: () => identity,
    current: () => true,
    exchange,
  });
  await expect(handle({}, { ...request, accessToken: "not-accepted" })).rejects.toThrow(
    "TEAMS_PEOPLE_INVALID",
  );
  expect(exchange).not.toHaveBeenCalled();
});

test("absent service reports unavailable and successful replies expose no credentials", async () => {
  const deps = { trusted: () => true, identity: () => identity, current: () => true };
  await expect(createPeopleHandler({ ...deps, exchange: null })({}, request)).rejects.toThrow(
    "TEAMS_PEOPLE_UNAVAILABLE",
  );
  const result = await createPeopleHandler({ ...deps, exchange: async () => reply })({}, request);
  expect(result).toEqual(reply);
  expect(JSON.stringify(result)).not.toContain(identity.accessToken);
});

test.each(["success", "failure"])("account switch fences a late %s", async (outcome) => {
  let current = true;
  const handle = createPeopleHandler({
    trusted: () => true,
    identity: () => identity,
    current: () => current,
    exchange: async () => {
      current = false;
      if (outcome === "failure") throw new Error("TEAMS_PEOPLE_LIMIT");
      return reply;
    },
  });
  await expect(handle({}, request)).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
});

test("foreign replies and backend details cannot cross the account boundary", async () => {
  const deps = { trusted: () => true, identity: () => identity, current: () => true };
  await expect(
    createPeopleHandler({ ...deps, exchange: async () => ({ ...reply, userId: other }) })(
      {},
      request,
    ),
  ).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  const error = await createPeopleHandler({
    ...deps,
    exchange: async () => {
      throw new Error("private backend detail", { cause: identity });
    },
  })({}, request).catch((cause: unknown) => cause);
  expect(error).toBeInstanceOf(Error);
  expect((error as Error).message).toBe("TEAMS_PEOPLE_UNAVAILABLE");
  expect((error as Error).cause).toBeUndefined();
  expect(Object.keys(error as object)).toEqual([]);
});

test("a deletion freeze from the identity owner fences a delayed reply even before controller generation changes", async () => {
  let blocked = false;
  const handle = createPeopleHandler({
    trusted: () => true,
    identity: () => (blocked ? null : identity),
    current: () => true,
    exchange: async () => {
      blocked = true;
      return reply;
    },
  });
  await expect(handle({}, request)).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
});
