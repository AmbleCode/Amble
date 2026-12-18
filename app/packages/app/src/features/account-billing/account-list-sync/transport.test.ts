import { afterEach, expect, test, vi } from "vitest";
const userId = "11111111-1111-4111-8111-111111111111";
const fixture = vi.hoisted(() => ({
  bridge: undefined as { listSync?: (input: unknown) => Promise<unknown> } | undefined,
  current: true,
  token: "fixture-token" as string | null,
}));
vi.mock("@/features/account-billing/account", () => ({
  getAccountBridge: () => fixture.bridge,
  accountServiceConfiguration: () => ({
    url: "https://fixture.supabase.co",
    key: "fixture-public",
  }),
  getAccountAccessToken: async () => fixture.token,
  getAccountSessionGeneration: () => 1,
  isAccountSessionCurrent: () => fixture.current,
}));
import { exchangeAccountLists } from "./transport";
afterEach(() => {
  vi.unstubAllGlobals();
  fixture.bridge = undefined;
  fixture.current = true;
  fixture.token = "fixture-token";
});
test("uses the optional Main capability without requesting a renderer token", async () => {
  const listSync = vi.fn(async () => ({ userId, entries: {} }));
  fixture.bridge = { listSync };
  fixture.token = null;
  expect(await exchangeAccountLists({ userId, changes: {} })).toEqual({ userId, entries: {} });
  expect(listSync).toHaveBeenCalledOnce();
});
test("reports a capacity refusal distinctly and never exposes service detail", async () => {
  // Permanent for this account: it must not be reported as a network fault, and no
  // service text may cross into the renderer.
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () => new Response(JSON.stringify({ message: "ACCOUNT_SYNC_LIMIT" }), { status: 400 }),
    ),
  );
  await expect(exchangeAccountLists({ userId, changes: {} })).rejects.toThrow("ACCOUNT_SYNC_LIMIT");

  for (const [status, body] of [
    [404, ""],
    [426, ""],
    [400, "private backend text"],
    [400, JSON.stringify({ message: "ACCOUNT_SYNC_INVALID" })],
  ] as const) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(body as string, { status: status as number })),
    );
    await expect(exchangeAccountLists({ userId, changes: {} })).rejects.toThrow(
      "ACCOUNT_SYNC_UNAVAILABLE",
    );
  }
});

/**
 * Every string reachable from an error, including the `cause` chain. A renderer-side
 * diagnostic exporter walks this, so anything retained here would reach an export.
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
  const secret = "sk_live_fixture_do_not_leak";
  const leaking = JSON.stringify({
    message: `ACCOUNT_SYNC_INVALID: query failed for agent ${secret}`,
    detail: secret,
    hint: `select ... where token='${secret}'`,
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(leaking, { status: 400 })),
  );
  const thrown = await exchangeAccountLists({ userId, changes: {} }).catch(
    (error: unknown) => error,
  );
  expect(thrown).toBeInstanceOf(Error);
  expect((thrown as Error).message).toBe("ACCOUNT_SYNC_UNAVAILABLE");
  expect(reachableText(thrown)).not.toContain(secret);
  expect(reachableText(thrown)).not.toContain("select");
  expect(Object.keys(thrown as object)).toEqual([]);
  expect((thrown as Error).cause).toBeUndefined();
});

test("a capacity refusal is a bare code with no metadata either", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () => new Response(JSON.stringify({ message: "ACCOUNT_SYNC_LIMIT" }), { status: 400 }),
    ),
  );
  const thrown = await exchangeAccountLists({ userId, changes: {} }).catch(
    (error: unknown) => error,
  );
  expect((thrown as Error).message).toBe("ACCOUNT_SYNC_LIMIT");
  expect(Object.keys(thrown as object)).toEqual([]);
  expect((thrown as Error).cause).toBeUndefined();
});

test("a bridge failure carrying service detail retains nothing", async () => {
  const secret = "sk_live_fixture_do_not_leak";
  fixture.bridge = {
    listSync: vi.fn(async () => {
      throw new Error(`ACCOUNT_SYNC_UNAVAILABLE from main: ${secret}`);
    }),
  };
  const thrown = await exchangeAccountLists({ userId, changes: {} }).catch(
    (error: unknown) => error,
  );
  expect((thrown as Error).message).toBe("ACCOUNT_SYNC_UNAVAILABLE");
  expect(reachableText(thrown)).not.toContain(secret);
  expect(Object.keys(thrown as object)).toEqual([]);
  expect((thrown as Error).cause).toBeUndefined();
});

test("oversized pending is reported as capacity without any network or bridge call", async () => {
  const fetcher = vi.fn<typeof fetch>(async () => new Response("{}"));
  vi.stubGlobal("fetch", fetcher);
  fixture.token = "fixture-token";
  // Local persistence legitimately retains pending past the wire budget. That must not
  // become a ZodError the engine retries forever.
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
  await expect(exchangeAccountLists({ userId, changes: oversized } as never)).rejects.toThrow(
    "ACCOUNT_SYNC_LIMIT",
  );
  expect(fetcher).not.toHaveBeenCalled();

  // The Main bridge must not be dispatched either: capacity is decided before any send.
  const listSync = vi.fn();
  fixture.bridge = { listSync };
  await expect(exchangeAccountLists({ userId, changes: oversized } as never)).rejects.toThrow(
    "ACCOUNT_SYNC_LIMIT",
  );
  expect(listSync).not.toHaveBeenCalled();
});

test("a malformed request is still rejected as invalid, never as capacity", async () => {
  const fetcher = vi.fn<typeof fetch>(async () => new Response("{}"));
  vi.stubGlobal("fetch", fetcher);
  await expect(
    exchangeAccountLists({ userId, changes: { bad: { kind: "chat" } } } as never),
  ).rejects.not.toThrow("ACCOUNT_SYNC_LIMIT");
  expect(fetcher).not.toHaveBeenCalled();
});

test("a capacity refusal from the Main bridge is preserved, other failures are not", async () => {
  fixture.bridge = {
    listSync: vi.fn(async () => {
      throw new Error("ACCOUNT_SYNC_LIMIT");
    }),
  };
  await expect(exchangeAccountLists({ userId, changes: {} })).rejects.toThrow("ACCOUNT_SYNC_LIMIT");

  fixture.bridge = {
    listSync: vi.fn(async () => {
      throw new Error("private backend text");
    }),
  };
  await expect(exchangeAccountLists({ userId, changes: {} })).rejects.toThrow(
    "ACCOUNT_SYNC_UNAVAILABLE",
  );
});

test("native/browser transport sends only the current account bearer and presentation patch", async () => {
  const fetcher = vi.fn<typeof fetch>(
    async () => new Response(JSON.stringify({ userId, entries: {} })),
  );
  vi.stubGlobal("fetch", fetcher);
  await exchangeAccountLists({ userId, changes: {} });
  expect(fetcher.mock.calls[0][1]?.headers).toMatchObject({
    Authorization: "Bearer fixture-token",
  });
  expect(fetcher.mock.calls[0][1]?.body).toBe(JSON.stringify({ p_changes: {}, p_seed: null }));
});
test("signed-out and superseded sessions cannot dispatch or consume a held response", async () => {
  const fetcher = vi.fn<typeof fetch>(async () => {
    fixture.current = false;
    return new Response(JSON.stringify({ userId, entries: {} }));
  });
  vi.stubGlobal("fetch", fetcher);
  fixture.current = false;
  await expect(exchangeAccountLists({ userId, changes: {} })).rejects.toThrow(
    "ACCOUNT_AUTH_REQUIRED",
  );
  expect(fetcher).not.toHaveBeenCalled();
  fixture.current = true;
  await expect(exchangeAccountLists({ userId, changes: {} })).rejects.toThrow(
    "ACCOUNT_AUTH_REQUIRED",
  );
});
test("bounds response bodies and does not expose private backend failure text", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("x".repeat(524289))),
  );
  await expect(exchangeAccountLists({ userId, changes: {} })).rejects.toThrow(
    "ACCOUNT_SYNC_INVALID",
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("private backend text", { status: 500 })),
  );
  await expect(exchangeAccountLists({ userId, changes: {} })).rejects.toThrow(
    "ACCOUNT_SYNC_UNAVAILABLE",
  );
});

test("refuses to upload pins or list order, before any bridge or network call", async () => {
  const changes = {
    '["order","projects",""]': { kind: "order", scope: "projects", keys: ["a"] },
  } as const;
  await expect(exchangeAccountLists({ userId, changes: changes as never })).rejects.toThrow(
    "ACCOUNT_SYNC_READ_ONLY",
  );
  await expect(exchangeAccountLists({ userId, changes: {}, seed: {} })).rejects.toThrow(
    "ACCOUNT_SYNC_READ_ONLY",
  );
});
