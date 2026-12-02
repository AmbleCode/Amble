import { expect, test } from "vitest";
import {
  ACCOUNT_LIST_SYNC_MAX_BYTES,
  AccountListEntriesSchema,
  AccountListSyncRequestSchema,
  accountListEntryKey,
} from "@getpaseo/protocol/account-list-sync";
import { classifyRequest, exceedsWireBudget } from "./wire-budget";
const userId = "11111111-1111-4111-8111-111111111111";
const chat = (agentId: string) => ({
  kind: "chat" as const,
  workspaceKey: "host:workspace",
  agentId,
  open: false,
  hidden: true,
  pinned: false,
});
const entries = (count: number, prefix = "a") =>
  Object.fromEntries(
    Array.from({ length: count }, (_, index) => {
      const value = chat(`${prefix}${index}`);
      return [accountListEntryKey(value), value];
    }),
  );
const request = (changes: unknown, seed?: unknown) => ({
  userId,
  changes,
  ...(seed ? { seed } : {}),
});

test("a request inside the budget is valid", () => {
  expect(classifyRequest(request(entries(10)))).toBe("valid");
  expect(exceedsWireBudget(entries(10))).toBe(false);
});

test("structurally valid pending past the entry count is capacity, not invalid", () => {
  const oversized = entries(2049);
  expect(exceedsWireBudget(oversized)).toBe(true);
  expect(classifyRequest(request(oversized))).toBe("capacity");
});

test("structurally valid pending past the byte budget is capacity", () => {
  // Long identifiers so bytes bind well before the 2,048-entry count.
  const wide = entries(600, "x".repeat(200));
  expect(exceedsWireBudget(wide)).toBe(true);
  expect(classifyRequest(request(wide))).toBe("capacity");
});

test("an oversized seed is capacity too", () => {
  expect(classifyRequest(request(entries(10), entries(2049)))).toBe("capacity");
});

test("a malformed request stays invalid and is never reported as capacity", () => {
  for (const changes of [
    null,
    [],
    "string",
    { arbitrary: chat("a") },
    { [accountListEntryKey(chat("a"))]: { ...chat("a"), content: "private" } },
    { [accountListEntryKey(chat("a"))]: { ...chat("a"), open: "true" } },
    { [accountListEntryKey(chat("a"))]: { kind: "nonsense" } },
  ]) {
    expect(classifyRequest(request(changes))).toBe("invalid");
  }
  // A malformed user id is invalid, not capacity.
  expect(classifyRequest({ userId: "forged", changes: entries(2049) })).toBe("invalid");
  expect(classifyRequest(null)).toBe("invalid");
});

test("order entries are recognised in both directions", () => {
  const order = { kind: "order" as const, scope: "projects" as const, keys: ["a", "b"] };
  expect(classifyRequest(request({ [accountListEntryKey(order)]: order }))).toBe("valid");
  // Deliberately not a valid order entry: the scope is outside the closed set.
  const badScope = { kind: "order", scope: "everything", keys: [] } as unknown as Record<
    string,
    unknown
  >;
  expect(
    classifyRequest(
      request({ [accountListEntryKey(order).replace(order.scope, "everything")]: badScope }),
    ),
  ).toBe("invalid");
});

test("a UUID the shared schema supports is accepted, then classified on size", () => {
  // The local classifier previously used a `[1-5]` version regex, narrower than the shared
  // schema. Every UUID the schema accepts must reach the budget check, not be called invalid.
  for (const supported of [
    "00000000-0000-0000-0000-000000000000",
    "11111111-1111-7111-8111-111111111111",
    "ffffffff-ffff-4fff-bfff-ffffffffffff",
    "FFFFFFFF-FFFF-4FFF-BFFF-FFFFFFFFFFFF",
  ]) {
    expect(AccountListSyncRequestSchema.safeParse({ userId: supported, changes: {} }).success).toBe(
      true,
    );
    expect(classifyRequest({ userId: supported, changes: {} })).toBe("valid");
    expect(classifyRequest({ userId: supported, changes: entries(2049) })).toBe("capacity");
  }
});

test("an unknown top-level key is invalid even when the payload is oversized", () => {
  // Decided by the shared strictObject, not by a local key check, so an extra field can
  // never be reported as capacity.
  const oversized = entries(2049);
  expect(classifyRequest({ ...request(oversized), unexpected: true })).toBe("invalid");
  expect(classifyRequest({ ...request(oversized), seed: {}, extra: 1 })).toBe("invalid");
  // The same request without the extra field is capacity.
  expect(classifyRequest(request(oversized))).toBe("capacity");
});

test("a missing or non-object payload map is invalid, never capacity", () => {
  for (const changes of [undefined, null, "text", 42, []]) {
    expect(classifyRequest({ userId, changes })).toBe("invalid");
  }
  // A seed that is not a map, alongside an oversized changes map, is still invalid.
  expect(classifyRequest({ userId, changes: entries(2049), seed: "nope" })).toBe("invalid");
});

test("the relaxed entry map never rejects what the wire schema accepts", () => {
  // Drift guard: the relaxed map must be a strict superset of the wire schema's acceptance,
  // differing only on the aggregate bounds.
  const samples = [
    {},
    entries(1),
    entries(10),
    entries(2047),
    entries(2049),
    { arbitrary: { kind: "chat" } },
    { [accountListEntryKey(chat("a"))]: { ...chat("a"), content: "private" } },
    { [accountListEntryKey(chat("a"))]: { ...chat("a"), open: "yes" } },
  ];
  for (const sample of samples) {
    const wire = AccountListEntriesSchema.safeParse(sample).success;
    const relaxed = classifyRequest(request(sample));
    if (wire) expect(relaxed).toBe("valid");
    // Where the wire schema rejects, the relaxed one accepts only for size.
    else if (relaxed === "capacity")
      expect(Object.keys(sample).length > 2048 || exceedsWireBudget(sample)).toBe(true);
  }
});

test("the byte measure is the shared wire budget", () => {
  // Sanity that this reads the protocol constant rather than a private copy.
  expect(ACCOUNT_LIST_SYNC_MAX_BYTES).toBe(262144);
  // With realistic identifiers the byte budget binds before the 2,048-entry count, so the
  // client and the server must agree on which one refuses. Both bounds are enforced; this
  // just records that bytes are the binding one here, not that the count cap is absent.
  expect(exceedsWireBudget(entries(2047))).toBe(true);
  expect(classifyRequest(request(entries(10)))).toBe("valid");
});
