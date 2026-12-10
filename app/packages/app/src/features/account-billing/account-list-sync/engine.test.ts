import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  accountListEntryKey,
  type AccountListEntries,
  type AccountListEntry,
} from "@getpaseo/protocol/account-list-sync";
import { changedListEntries, startListSync } from "./engine";
const userId = "11111111-1111-4111-8111-111111111111";
const chat = (agentId: string, open = true): AccountListEntry => ({
  kind: "chat",
  workspaceKey: "host:workspace",
  agentId,
  open,
  pinned: open,
  hidden: !open,
});
const entries = (...values: AccountListEntry[]): AccountListEntries =>
  Object.fromEntries(values.map((entry) => [accountListEntryKey(entry), entry]));
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());
function fixture(initial = entries(chat("a"))) {
  let local = initial;
  let pending: AccountListEntries = {};
  let current = true;
  let listener = () => {};
  let server: AccountListEntries = {};
  const apply = vi.fn((value: AccountListEntries) => {
    local = value;
    listener();
  });
  const exchange = vi.fn(async (input) => {
    server = { ...(Object.keys(server).length ? server : (input.seed ?? {})), ...input.changes };
    return { userId, entries: server };
  });
  const status = vi.fn();
  const engine = startListSync({
    userId,
    current: () => current,
    read: () => local,
    apply,
    subscribe: (fn) => {
      listener = fn;
      return () => {
        listener = () => {};
      };
    },
    exchange,
    pending: () => pending,
    savePending: (value) => {
      pending = value;
    },
    status,
  });
  return {
    engine,
    apply,
    exchange,
    status,
    edit: (value: AccountListEntries) => {
      local = value;
      listener();
    },
    pending: () => pending,
    local: () => local,
    /** Seeds one pending entry, as a durable backlog would accumulate. */
    setPending: (key: string, entry: AccountListEntries[string]) => {
      pending = { ...pending, [key]: entry };
    },
    retire: () => {
      current = false;
    },
    remote: (value: AccountListEntries) => {
      server = value;
    },
  };
}
test("closing a removed tab produces a durable tombstone instead of losing the edit", () => {
  expect(Object.values(changedListEntries(entries(chat("a")), {}))).toEqual([chat("a", false)]);
});
test("seeds once, applies later remote closes and never echoes them", async () => {
  const f = fixture();
  await vi.advanceTimersByTimeAsync(0);
  expect(f.local()).toEqual(entries(chat("a")));
  f.remote(entries(chat("a", false)));
  await vi.advanceTimersByTimeAsync(10000);
  expect(f.local()).toEqual(entries(chat("a", false)));
  expect(f.pending()).toEqual({});
  expect(f.exchange.mock.calls[1][0].seed).toBeUndefined();
  f.engine.close();
});
test("keeps an edit made during a held response and sends it on the next exchange", async () => {
  const f = fixture();
  await vi.advanceTimersByTimeAsync(0);
  let resolve!: (value: unknown) => void;
  f.exchange.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }) as never,
  );
  f.edit(entries(chat("a", false)));
  await vi.advanceTimersByTimeAsync(300);
  f.edit(entries(chat("a", true)));
  resolve({ userId, entries: entries(chat("a", false)) });
  await vi.advanceTimersByTimeAsync(0);
  expect(f.local()).toEqual(entries(chat("a", true)));
  expect(f.pending()).toEqual(entries(chat("a", true)));
  await vi.advanceTimersByTimeAsync(300);
  expect(f.pending()).toEqual({});
  f.engine.close();
});
test("retains offline changes and retries without treating failure as synced", async () => {
  const f = fixture();
  await vi.advanceTimersByTimeAsync(0);
  f.exchange.mockRejectedValueOnce(new Error("offline"));
  f.edit(entries(chat("a", false)));
  await vi.advanceTimersByTimeAsync(300);
  expect(f.pending()).toEqual(entries(chat("a", false)));
  expect(f.status).toHaveBeenLastCalledWith("unavailable");
  await vi.advanceTimersByTimeAsync(4000);
  expect(f.pending()).toEqual({});
  f.engine.close();
});
test("account switching, sign-out and disable retire held responses", async () => {
  const f = fixture();
  await vi.advanceTimersByTimeAsync(0);
  f.apply.mockClear();
  let resolve!: (value: unknown) => void;
  f.exchange.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }) as never,
  );
  void f.engine.flush();
  f.retire();
  f.engine.close();
  resolve({ userId, entries: entries(chat("private")) });
  await vi.advanceTimersByTimeAsync(60000);
  expect(f.apply).not.toHaveBeenCalled();
  expect(f.exchange).toHaveBeenCalledTimes(2);
});
test("rejects another account's response without applying it", async () => {
  const f = fixture();
  await vi.advanceTimersByTimeAsync(0);
  f.apply.mockClear();
  f.exchange.mockResolvedValueOnce({
    userId: "22222222-2222-4222-8222-222222222222",
    entries: entries(chat("private")),
  });
  await f.engine.flush();
  expect(f.apply).not.toHaveBeenCalled();
  f.engine.close();
});
test("does not clear lists before the initial account read completes", async () => {
  const f = fixture();
  f.engine.reapply();
  expect(f.apply).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(0);
  f.engine.close();
});

test("capacity is permanent: retry stops, pending is kept, and a fresh edit stays local", async () => {
  const f = fixture();
  await vi.advanceTimersByTimeAsync(0);
  f.exchange.mockRejectedValue(new Error("ACCOUNT_SYNC_LIMIT"));
  f.edit(entries(chat("a", false)));
  await vi.advanceTimersByTimeAsync(300);
  expect(f.status).toHaveBeenLastCalledWith("capacity");
  expect(f.pending()).toEqual(entries(chat("a", false)));
  expect(f.engine.atCapacity).toBe(true);
  // No timer is armed, so repeated advancing must not produce another exchange.
  const calls = f.exchange.mock.calls.length;
  await vi.advanceTimersByTimeAsync(300000);
  expect(f.exchange.mock.calls.length).toBe(calls);
  // Local work is still accepted and still pending.
  f.edit(entries(chat("a", false), chat("b")));
  await vi.advanceTimersByTimeAsync(300);
  expect(f.pending()).toEqual(entries(chat("a", false), chat("b")));
  expect(f.exchange.mock.calls.length).toBe(calls);
  f.engine.close();
});

test("a backlog past the wire budget is treated as permanent capacity, not a retry loop", async () => {
  // Durable pending legitimately exceeds the wire budget. The transport classifies that as
  // capacity, so the engine must stop retrying and keep the backlog intact rather than
  // backing off against a request that can never be accepted.
  const f = fixture();
  await vi.advanceTimersByTimeAsync(0);
  f.exchange.mockRejectedValue(new Error("ACCOUNT_SYNC_LIMIT"));
  const backlog = Object.fromEntries(
    Array.from({ length: 2049 }, (_, index) => {
      const entry = chat(`b${index}`);
      return [accountListEntryKey(entry), entry];
    }),
  );
  // A backlog of the size durable persistence may legitimately hold. Seeding pending
  // directly is the state after a restart with an unsent backlog.
  for (const [key, entry] of Object.entries(backlog)) f.setPending(key, entry);
  expect(Object.keys(f.pending())).toHaveLength(2049);
  // One exchange: this is the deliberate retry the engine still permits.
  await f.engine.retryAfterCapacity();
  expect(f.status).toHaveBeenLastCalledWith("capacity");
  expect(f.engine.atCapacity).toBe(true);
  // The backlog is retained verbatim; nothing is batched, dropped or truncated.
  expect(Object.keys(f.pending())).toHaveLength(2049);
  const calls = f.exchange.mock.calls.length;
  await vi.advanceTimersByTimeAsync(600000);
  expect(f.exchange.mock.calls.length).toBe(calls);
  f.engine.close();
});

test("only a deliberate retry exchanges again after capacity, and success resumes syncing", async () => {
  const f = fixture();
  await vi.advanceTimersByTimeAsync(0);
  f.exchange.mockRejectedValue(new Error("ACCOUNT_SYNC_LIMIT"));
  f.edit(entries(chat("a", false)));
  await vi.advanceTimersByTimeAsync(300);
  expect(f.status).toHaveBeenLastCalledWith("capacity");
  f.exchange.mockResolvedValue({ userId, entries: entries(chat("a", false)) });
  await f.engine.retryAfterCapacity();
  expect(f.status).toHaveBeenLastCalledWith("synced");
  expect(f.pending()).toEqual({});
  expect(f.engine.atCapacity).toBe(false);
  f.engine.close();
});

test("closed chats that were never pinned are not sent to the account", async () => {
  const f = fixture(entries(chat("a"), chat("closed", false)));
  await vi.advanceTimersByTimeAsync(0);
  expect(f.exchange.mock.calls[0][0].seed).toEqual(entries(chat("a")));
  f.edit(entries(chat("a"), chat("closed", false), chat("another", false)));
  await vi.advanceTimersByTimeAsync(300);
  expect(f.pending()).toEqual({});
  const sent = JSON.stringify(f.exchange.mock.calls);
  expect(sent).not.toContain('"agentId":"closed"');
  expect(sent).not.toContain('"agentId":"another"');
  f.engine.close();
});

test("unpinning a chat is still sent, so other devices unpin it too", async () => {
  const f = fixture();
  await vi.advanceTimersByTimeAsync(0);
  f.edit(entries(chat("a", false)));
  await vi.advanceTimersByTimeAsync(300);
  expect(f.exchange.mock.calls[1][0].changes).toEqual(entries(chat("a", false)));
  f.engine.close();
});

test("a saved backlog of closed chats is dropped, and syncing carries on", async () => {
  const f = fixture();
  await vi.advanceTimersByTimeAsync(0);
  for (let index = 0; index < 2049; index += 1) {
    const entry = chat(`old${index}`, false);
    f.setPending(accountListEntryKey(entry), entry);
  }
  await f.engine.flush();
  expect(f.exchange.mock.calls.at(-1)![0].changes).toEqual({});
  expect(f.pending()).toEqual({});
  expect(f.status).toHaveBeenLastCalledWith("synced");
  f.engine.close();
});

test("a transient failure is not reported as capacity and still backs off", async () => {
  const f = fixture();
  await vi.advanceTimersByTimeAsync(0);
  f.exchange.mockRejectedValue(new Error("ACCOUNT_SYNC_UNAVAILABLE"));
  f.edit(entries(chat("a", false)));
  await vi.advanceTimersByTimeAsync(300);
  expect(f.status).toHaveBeenLastCalledWith("unavailable");
  expect(f.engine.atCapacity).toBe(false);
  const calls = f.exchange.mock.calls.length;
  await vi.advanceTimersByTimeAsync(4000);
  expect(f.exchange.mock.calls.length).toBeGreaterThan(calls);
  f.engine.close();
});

test("replays only this account's cached state while offline", async () => {
  const saved = entries(chat("cached"));
  let local: AccountListEntries = {};
  const engine = startListSync({
    userId,
    current: () => true,
    read: () => local,
    apply: (value) => {
      local = value;
    },
    subscribe: () => () => {},
    exchange: async () => {
      throw new Error("offline");
    },
    pending: () => entries(chat("cached", false)),
    savePending: () => {},
    status: () => {},
    cached: () => saved,
  });
  expect(local).toEqual(entries(chat("cached", false)));
  await vi.advanceTimersByTimeAsync(0);
  engine.reapply();
  expect(local).toEqual(entries(chat("cached", false)));
  engine.close();
});
