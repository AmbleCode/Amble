import { expect, test } from "vitest";
import {
  ACCOUNT_LIST_SYNC_MAX_BYTES,
  AccountListSyncRequestSchema,
  AccountListEntriesSchema,
  accountListEntryKey,
} from "./account-list-sync.js";
const chat = {
  kind: "chat" as const,
  workspaceKey: "host:workspace",
  agentId: "agent",
  open: true,
  hidden: false,
  pinned: false,
};
const bytes = (entries: unknown) => new TextEncoder().encode(JSON.stringify(entries)).length;
test("accepts bounded presentation state with canonical identities", () => {
  expect(
    AccountListSyncRequestSchema.safeParse({
      userId: "11111111-1111-4111-8111-111111111111",
      changes: { [accountListEntryKey(chat)]: chat },
    }).success,
  ).toBe(true);
});
test.each([
  { arbitrary: chat },
  { [accountListEntryKey(chat)]: { ...chat, content: "private" } },
  { [accountListEntryKey(chat)]: { ...chat, open: "true" } },
  Object.fromEntries(
    Array.from({ length: 2049 }, (_, index) => {
      const value = { ...chat, agentId: String(index) };
      return [accountListEntryKey(value), value];
    }),
  ),
])("rejects malformed, extra-content and oversized records", (entries) => {
  expect(AccountListEntriesSchema.safeParse(entries).success).toBe(false);
});

// Shortest possible identifiers, so the 2,048-entry count bound binds before bytes.
const closedChats = (
  count: number,
  agentId: (index: number) => string = (index) => `${index}`,
  workspaceKey = "w",
) =>
  Object.fromEntries(
    Array.from({ length: count }, (_, index) => {
      const value = {
        ...chat,
        workspaceKey,
        agentId: agentId(index),
        open: false,
        hidden: true,
        pinned: false,
      };
      return [accountListEntryKey(value), value];
    }),
  );

// The server used to count `jsonb::text`, which adds whitespace after ':' and ','. A
// 1,529-entry payload measured 242,421 bytes here but 262,297 there, so the client
// accepted it and the server raised ACCOUNT_SYNC_LIMIT. Both sides now measure the same
// compact form, so the old disagreement is closed.
test("closed-chat history that used to over-refuse is accepted at the old rejection count", () => {
  const entries = closedChats(1529);
  expect(bytes(entries)).toBeLessThanOrEqual(ACCOUNT_LIST_SYNC_MAX_BYTES);
  expect(AccountListEntriesSchema.safeParse(entries).success).toBe(true);
});

test("the byte budget rejects exactly where the client measure crosses it", () => {
  // Identifiers long enough that bytes, not the 2,048-entry count, are the binding bound.
  const wide = (count: number) =>
    closedChats(count, (index) => `${String(index).padStart(6, "0")}${"x".repeat(180)}`);
  let accepted = 1;
  while (accepted < 2048 && AccountListEntriesSchema.safeParse(wide(accepted + 1)).success)
    accepted += 1;
  expect(accepted).toBeLessThan(2048);
  expect(AccountListEntriesSchema.safeParse(wide(accepted)).success).toBe(true);
  expect(bytes(wide(accepted))).toBeLessThanOrEqual(ACCOUNT_LIST_SYNC_MAX_BYTES);
  expect(AccountListEntriesSchema.safeParse(wide(accepted + 1)).success).toBe(false);
  expect(bytes(wide(accepted + 1))).toBeGreaterThan(ACCOUNT_LIST_SYNC_MAX_BYTES);
});

test("the entry-count bound still applies independently of the byte budget", () => {
  expect(AccountListEntriesSchema.safeParse(closedChats(2048)).success).toBe(true);
  expect(AccountListEntriesSchema.safeParse(closedChats(2049)).success).toBe(false);
});

test("multi-byte identifiers are measured in UTF-8 bytes, not characters", () => {
  // 40 astral characters: a character count under-measures this payload 4x. Fill the
  // budget with multi-byte identifiers so a character-based measure would wrongly pass.
  const unicode = (index: number) => `${String(index).padStart(4, "0")}${"🙂".repeat(40)}`;
  let accepted = 1;
  while (
    accepted < 2048 &&
    AccountListEntriesSchema.safeParse(closedChats(accepted + 1, unicode)).success
  )
    accepted += 1;
  const fits = closedChats(accepted, unicode);
  const over = closedChats(accepted + 1, unicode);
  // Exactly at the budget by bytes; the character count is far lower, which is the bug.
  expect(bytes(fits)).toBeLessThanOrEqual(ACCOUNT_LIST_SYNC_MAX_BYTES);
  expect(String(fits).length).toBeLessThan(ACCOUNT_LIST_SYNC_MAX_BYTES);
  expect(bytes(over)).toBeGreaterThan(ACCOUNT_LIST_SYNC_MAX_BYTES);
});

test("identifiers containing quotes and backslashes stay valid", () => {
  const escaped = { ...chat, agentId: 'a"b\\c' };
  expect(
    AccountListEntriesSchema.safeParse({ [accountListEntryKey(escaped)]: escaped }).success,
  ).toBe(true);
});
