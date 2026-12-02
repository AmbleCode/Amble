import { expect, test, vi } from "vitest";
import { createConversationSharesHandler } from "./conversation-shares-handler.js";

const identity = {
  userId: "owner",
  generation: 1,
  accessToken: "private",
  signal: new AbortController().signal,
};
test("IPC authentication precedes identity access, parsing and hosted operations", async () => {
  const read = vi.fn();
  const exchange = vi.fn();
  const handler = createConversationSharesHandler({
    trusted: () => false,
    identity: read,
    current: () => true,
    exchange,
  });
  await expect(handler({}, null)).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(read).not.toHaveBeenCalled();
  expect(exchange).not.toHaveBeenCalled();
});
test("a retired account cannot receive late shared-link metadata", async () => {
  let current = true;
  let release!: (value: { links: [] }) => void;
  const handler = createConversationSharesHandler({
    trusted: () => true,
    identity: () => identity,
    current: () => current,
    exchange: () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  });
  const result = handler({}, { action: "list" });
  current = false;
  release({ links: [] });
  await expect(result).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
});
test("invalid commands and signed-out callers never dispatch", async () => {
  const exchange = vi.fn();
  const deps = { trusted: () => true, identity: () => identity, current: () => true, exchange };
  await expect(
    createConversationSharesHandler(deps)({}, { action: "list", ownerId: "foreign" }),
  ).rejects.toThrow("SESSION_LINK_INVALID");
  await expect(
    createConversationSharesHandler({ ...deps, identity: () => null })({}, { action: "list" }),
  ).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(exchange).not.toHaveBeenCalled();
});
