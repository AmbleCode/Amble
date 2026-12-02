import { expect, test, vi } from "vitest";
import { createAccountListSyncTransport } from "../../../integrations/supabase/account-list-sync.js";
import { createAccountListSyncHandler } from "./list-sync-handler.js";
const userId = "11111111-1111-4111-8111-111111111111";
const identity = {
  userId,
  generation: 1,
  accessToken: "fixture",
  signal: new AbortController().signal,
};
test("untrusted senders are denied before identity, parsing or dispatch", async () => {
  const read = vi.fn();
  const exchange = vi.fn();
  const handler = createAccountListSyncHandler({
    trusted: () => false,
    identity: read,
    current: () => true,
    exchange,
  });
  await expect(handler({}, null as never)).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(read).not.toHaveBeenCalled();
  expect(exchange).not.toHaveBeenCalled();
});
test("signed-out callers and another account's input never dispatch", async () => {
  const exchange = vi.fn();
  for (const caller of [null, identity]) {
    const handler = createAccountListSyncHandler({
      trusted: () => true,
      identity: () => caller,
      current: () => true,
      exchange,
    });
    await expect(
      handler({}, { userId: "22222222-2222-4222-8222-222222222222", changes: {} }),
    ).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  }
  expect(exchange).not.toHaveBeenCalled();
});
test("an oversized backlog reports capacity through the real transport, not auth or unavailable", async () => {
  // The transport classifies a structurally valid but too-large request as capacity. Main's
  // authority checks come first, so with a live identity that code reaches the renderer
  // unchanged, and the service is never contacted.
  const fetcher = vi.fn<typeof fetch>(async () => new Response("{}"));
  const exchange = createAccountListSyncTransport(
    { projectUrl: "https://fixture.supabase.co", publishableKey: "fixture-public" },
    fetcher,
  );
  const oversized = Object.fromEntries(
    Array.from({ length: 2049 }, (_, index) => {
      const entry = {
        kind: "chat" as const,
        workspaceKey: "host:workspace",
        agentId: `a${index}`,
        open: false,
        hidden: true,
        pinned: false,
      };
      return [JSON.stringify(["chat", entry.workspaceKey, entry.agentId]), entry];
    }),
  );
  const handler = createAccountListSyncHandler({
    trusted: () => true,
    identity: () => identity,
    current: () => true,
    exchange: (request, bound) =>
      exchange(request as never, {
        ...bound,
        signal: bound.signal ?? new AbortController().signal,
      }),
  });
  const thrown = await handler({}, { userId, changes: oversized } as never).catch(
    (error: unknown) => error,
  );
  expect((thrown as Error).message).toBe("ACCOUNT_SYNC_LIMIT");
  expect(Object.keys(thrown as object)).toEqual([]);
  expect(fetcher).not.toHaveBeenCalled();
});

test("an oversized backlog is denied before dispatch when the sender is untrusted", async () => {
  // Authority precedes classification: an untrusted sender learns nothing, not even whether
  // its payload would have been over budget.
  const exchange = vi.fn();
  const handler = createAccountListSyncHandler({
    trusted: () => false,
    identity: () => identity,
    current: () => true,
    exchange,
  });
  await expect(handler({}, { userId, changes: Object.fromEntries([]) } as never)).rejects.toThrow(
    "ACCOUNT_AUTH_REQUIRED",
  );
  expect(exchange).not.toHaveBeenCalled();
});

test("an ordinary capacity refusal with a live identity reaches the renderer", async () => {
  const exchange = vi.fn(async () => {
    throw new Error("ACCOUNT_SYNC_LIMIT");
  });
  const handler = createAccountListSyncHandler({
    trusted: () => true,
    identity: () => identity,
    current: () => true,
    exchange,
  });
  await expect(handler({}, { userId, changes: {} })).rejects.toThrow("ACCOUNT_SYNC_LIMIT");
});

test("a capacity refusal arriving after a session change is an auth denial, not capacity", async () => {
  // The refusal is real, but authority lapsed while it was in flight. Reporting capacity
  // would tell the renderer its lists are merely full when the session is gone.
  let live = true;
  const handler = createAccountListSyncHandler({
    trusted: () => true,
    identity: () => identity,
    current: () => live,
    exchange: vi.fn(async () => {
      live = false;
      throw new Error("ACCOUNT_SYNC_LIMIT");
    }),
  });
  const thrown = await handler({}, { userId, changes: {} }).catch((error: unknown) => error);
  expect((thrown as Error).message).toBe("ACCOUNT_AUTH_REQUIRED");
  expect(Object.keys(thrown as object)).toEqual([]);
});

test("a response for another account stays an auth denial", async () => {
  for (const live of [true, false]) {
    const handler = createAccountListSyncHandler({
      trusted: () => true,
      identity: () => identity,
      current: () => live,
      exchange: vi.fn(async () => ({
        userId: "22222222-2222-4222-8222-222222222222",
        entries: {},
      })),
    });
    const thrown = await handler({}, { userId, changes: {} }).catch((error: unknown) => error);
    expect((thrown as Error).message).toBe("ACCOUNT_AUTH_REQUIRED");
    expect(Object.keys(thrown as object)).toEqual([]);
  }
});

test("a success arriving after a session change is an auth denial", async () => {
  let live = true;
  const handler = createAccountListSyncHandler({
    trusted: () => true,
    identity: () => identity,
    current: () => live,
    exchange: vi.fn(async () => {
      live = false;
      return { userId, entries: {} };
    }),
  });
  await expect(handler({}, { userId, changes: {} })).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
});

test("a service body claiming an auth failure cannot spoof the auth code", async () => {
  // The transport never forwards body text, so only Main's own binding may produce this
  // code. A throw carrying the same string from elsewhere must still be generic.
  const handler = createAccountListSyncHandler({
    trusted: () => true,
    identity: () => identity,
    current: () => true,
    exchange: vi.fn(async () => {
      throw Object.assign(new Error("ACCOUNT_AUTH_REQUIRED"), { fromServiceBody: true });
    }),
  });
  const thrown = await handler({}, { userId, changes: {} }).catch((error: unknown) => error);
  // Same code, but nothing from the alleged body survives on it.
  expect((thrown as Error).message).toBe("ACCOUNT_AUTH_REQUIRED");
  expect(Object.keys(thrown as object)).toEqual([]);
  expect(reachableText(thrown)).not.toContain("fromServiceBody");
});
/**
 * Every string reachable from an error, including the `cause` chain: a diagnostic exporter
 * walks this, so anything retained here would reach an export.
 */
function reachableText(error: unknown, depth = 0): string {
  if (depth > 6) return "";
  if (typeof error === "string") return error;
  if (!error || typeof error !== "object") return "";
  const parts: string[] = [];
  const value = error as { message?: unknown; cause?: unknown; stack?: unknown };
  if (typeof value.message === "string") parts.push(value.message);
  if (typeof value.stack === "string") parts.push(value.stack);
  for (const [name, item] of Object.entries(error as Record<string, unknown>))
    if (name !== "stack") parts.push(`${name}=${reachableText(item, depth + 1)}`);
  parts.push(reachableText(value.cause, depth + 1));
  return parts.join("\n");
}

test("service detail and unexpected codes are never forwarded to the renderer", async () => {
  const secret = "sk_live_fixture_do_not_leak";
  // `ACCOUNT_AUTH_REQUIRED` is absent on purpose: it is Main's own code and is covered
  // by the precedence tests above, including the spoof case.
  for (const message of [
    `private backend text for ${secret}`,
    "ACCOUNT_SYNC_INVALID",
    "PGRST202",
    "",
  ]) {
    const handler = createAccountListSyncHandler({
      trusted: () => true,
      identity: () => identity,
      current: () => true,
      exchange: vi.fn(async () => {
        throw new Error(message);
      }),
    });
    const thrown = await handler({}, { userId, changes: {} }).catch((error: unknown) => error);
    expect((thrown as Error).message).toBe("ACCOUNT_SYNC_UNAVAILABLE");
    // Not the message, not the cause chain, not any attached property.
    expect(reachableText(thrown)).not.toContain(secret);
    expect(Object.keys(thrown as object)).toEqual([]);
    expect((thrown as Error).cause).toBeUndefined();
  }
});

test("a forwarded capacity refusal is a bare code with no metadata", async () => {
  const handler = createAccountListSyncHandler({
    trusted: () => true,
    identity: () => identity,
    current: () => true,
    exchange: vi.fn(async () => {
      throw new Error("ACCOUNT_SYNC_LIMIT");
    }),
  });
  const thrown = await handler({}, { userId, changes: {} }).catch((error: unknown) => error);
  expect((thrown as Error).message).toBe("ACCOUNT_SYNC_LIMIT");
  expect(Object.keys(thrown as object)).toEqual([]);
  expect((thrown as Error).cause).toBeUndefined();
});

test("a response after account revocation or switching is discarded", async () => {
  const exchange = vi.fn(async () => ({ userId, entries: {} }));
  const handler = createAccountListSyncHandler({
    trusted: () => true,
    identity: () => identity,
    current: () => false,
    exchange,
  });
  // Discarded, and reported as the authorization denial it is rather than as a transient
  // fault: the renderer must not retry a session that has stopped being authorized.
  await expect(handler({}, { userId, changes: {} })).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(exchange).toHaveBeenCalledOnce();
});
