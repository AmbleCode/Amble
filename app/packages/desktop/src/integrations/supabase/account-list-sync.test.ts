import { expect, test, vi } from "vitest";
import { AccountListSyncRequestSchema } from "@getpaseo/protocol/account-list-sync";
import { createAccountListSyncTransport } from "./account-list-sync.js";
const userId = "11111111-1111-4111-8111-111111111111";
const identity = { userId, accessToken: "fixture-token", signal: new AbortController().signal };
const config = { projectUrl: "https://fixture.supabase.co", publishableKey: "fixture-public" };
test("sends the Main-owned bearer and only presentation data", async () => {
  const fetcher = vi.fn<typeof fetch>(
    async () => new Response(JSON.stringify({ userId, entries: {} })),
  );
  await createAccountListSyncTransport(config, fetcher)({ userId, changes: {} }, identity);
  expect(fetcher.mock.calls[0][0]).toBe(
    `${config.projectUrl}/rest/v1/rpc/exchange_account_list_state`,
  );
  expect(fetcher.mock.calls[0][1]?.headers).toMatchObject({
    Authorization: "Bearer fixture-token",
  });
});
test("refuses another account before network access", async () => {
  const fetcher = vi.fn();
  await expect(
    createAccountListSyncTransport(config, fetcher)(
      { userId: "22222222-2222-4222-8222-222222222222", changes: {} },
      identity,
    ),
  ).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(fetcher).not.toHaveBeenCalled();
});
test("does not expose backend errors or return another account's records", async () => {
  await expect(
    createAccountListSyncTransport(
      config,
      vi.fn(async () => new Response("private backend text", { status: 403 })),
    )({ userId, changes: {} }, identity),
  ).rejects.toThrow("ACCOUNT_SYNC_UNAVAILABLE");
  await expect(
    createAccountListSyncTransport(
      config,
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ userId: "22222222-2222-4222-8222-222222222222", entries: {} }),
          ),
      ),
    )({ userId, changes: {} }, identity),
  ).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
});

/**
 * Collects every string reachable from an error: the message, the `cause` chain, and any
 * own enumerable property. A diagnostic exporter walks exactly this, so a secret that
 * survives here would survive an export.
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

test("a refusal retains no service text in its message or diagnostic metadata", async () => {
  // A service error body shaped like a real leak: an identifier and a credential fragment.
  const secret = "sk_live_fixture_do_not_leak";
  const leaking = JSON.stringify({
    message: `ACCOUNT_SYNC_INVALID: query failed for agent ${secret}`,
    detail: secret,
    hint: `select ... where token='${secret}'`,
  });
  const thrown = await createAccountListSyncTransport(
    config,
    async () => new Response(leaking, { status: 400 }),
  )({ userId, changes: {} }, identity).catch((error: unknown) => error);

  expect(thrown).toBeInstanceOf(Error);
  const text = reachableText(thrown);
  expect(text).not.toContain(secret);
  expect(text).not.toContain("agent");
  expect(text).not.toContain("select");
  // The message is exactly the code, so nothing else can ride along in it.
  expect((thrown as Error).message).toBe("ACCOUNT_SYNC_UNAVAILABLE");
  expect(Object.keys(thrown as object)).toEqual([]);
  expect((thrown as Error).cause).toBeUndefined();
});

test("a capacity refusal is a bare code with no metadata either", async () => {
  const thrown = await createAccountListSyncTransport(
    config,
    async () => new Response(JSON.stringify({ message: "ACCOUNT_SYNC_LIMIT" }), { status: 400 }),
  )({ userId, changes: {} }, identity).catch((error: unknown) => error);

  expect((thrown as Error).message).toBe("ACCOUNT_SYNC_LIMIT");
  expect(Object.keys(thrown as object)).toEqual([]);
  expect((thrown as Error).cause).toBeUndefined();
});

test("forwards only the capacity code and no service detail", async () => {
  // Permanent for the account, so it must reach the renderer rather than collapsing into
  // the generic refusal that a network fault also produces.
  await expect(
    createAccountListSyncTransport(
      config,
      async () => new Response(JSON.stringify({ message: "ACCOUNT_SYNC_LIMIT" }), { status: 400 }),
    )({ userId, changes: {} }, identity),
  ).rejects.toThrow("ACCOUNT_SYNC_LIMIT");

  for (const [status, body] of [
    [400, "private backend text"],
    [400, JSON.stringify({ message: "ACCOUNT_SYNC_INVALID" })],
    [404, JSON.stringify({ code: "PGRST202" })],
    // An un-migrated service must never be reported as capacity.
    [404, ""],
    [426, ""],
    [500, "x".repeat(5000)],
  ] as const) {
    await expect(
      createAccountListSyncTransport(
        config,
        async () => new Response(body as string, { status: status as number }),
      )({ userId, changes: {} }, identity),
    ).rejects.toThrow("ACCOUNT_SYNC_UNAVAILABLE");
  }
});

test("a backlog past the wire budget is capacity and never reaches the network", async () => {
  // Local persistence legitimately retains pending past the wire budget. Main must report
  // the same permanent condition the service would, rather than a ZodError the renderer
  // cannot distinguish from a malformed payload.
  const fetcher = vi.fn<typeof fetch>();
  const transport = createAccountListSyncTransport(config, fetcher);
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
  const thrown = await transport({ userId, changes: oversized } as never, identity).catch(
    (error: unknown) => error,
  );
  expect((thrown as Error).message).toBe("ACCOUNT_SYNC_LIMIT");
  expect(fetcher).not.toHaveBeenCalled();

  // An oversized seed is the same condition.
  const seeded = await transport({ userId, changes: {}, seed: oversized } as never, identity).catch(
    (error: unknown) => error,
  );
  expect((seeded as Error).message).toBe("ACCOUNT_SYNC_LIMIT");
  expect(fetcher).not.toHaveBeenCalled();
});

test("the classifier decides UUID and unknown keys by the shared schema, not a local regex", async () => {
  const fetcher = vi.fn<typeof fetch>(async () => new Response("{}"));
  const transport = createAccountListSyncTransport(config, fetcher);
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
  // Every UUID the shared schema accepts must reach the budget check, not be called invalid.
  for (const supported of [
    "00000000-0000-0000-0000-000000000000",
    "11111111-1111-7111-8111-111111111111",
    "ffffffff-ffff-4fff-bfff-ffffffffffff",
  ]) {
    expect(AccountListSyncRequestSchema.safeParse({ userId: supported, changes: {} }).success).toBe(
      true,
    );
    const thrown = await transport(
      { userId: supported, changes: oversized } as never,
      identity,
    ).catch((error: unknown) => error);
    expect((thrown as Error).message).toBe("ACCOUNT_SYNC_LIMIT");
  }
  // An unknown top-level key is invalid even when the payload is oversized, because the
  // shared strictObject rejects it before the budget is consulted.
  for (const extra of [{ unexpected: true }, { seed: undefined, extra: 1 }]) {
    const thrown = await transport(
      { userId, changes: oversized, ...extra } as never,
      identity,
    ).catch((error: unknown) => error);
    expect((thrown as Error).message).not.toBe("ACCOUNT_SYNC_LIMIT");
  }
  expect(fetcher).not.toHaveBeenCalled();
});

test("a malformed request stays invalid and is never reported as capacity", async () => {
  const fetcher = vi.fn<typeof fetch>();
  const transport = createAccountListSyncTransport(config, fetcher);
  for (const changes of [
    { arbitrary: { kind: "chat" } },
    { '["chat","host:workspace","a"]': { kind: "chat" } },
    {
      '["chat","host:workspace","a"]': {
        kind: "chat",
        workspaceKey: "w",
        agentId: "a",
        open: "yes",
      },
    },
  ]) {
    const thrown = await transport({ userId, changes } as never, identity).catch(
      (error: unknown) => error,
    );
    expect((thrown as Error).message).not.toBe("ACCOUNT_SYNC_LIMIT");
  }
  expect(fetcher).not.toHaveBeenCalled();
});

test("rejects an oversized body before decoding it as account data", async () => {
  await expect(
    createAccountListSyncTransport(
      config,
      vi.fn(async () => new Response("x".repeat(524289))),
    )({ userId, changes: {} }, identity),
  ).rejects.toThrow("ACCOUNT_SYNC_INVALID");
});
