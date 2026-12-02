import pino from "pino";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { UsageReportEntry } from "@getpaseo/protocol/messages";
import { ReadCache } from "../read-cache.js";
import {
  USAGE_READ_CACHE_TTL_MS,
  UsageSession,
  type UsageSessionOptions,
} from "./usage-session.js";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function entry(id: string, fetchedAt = "2026-11-07T00:00:00.000Z"): UsageReportEntry {
  return {
    id,
    account: {},
    fetchedAt,
    sourceId: "fixture",
    sourceLabel: "Fixture",
    report: { status: "available", windows: [] },
  };
}

function usage(overrides: Partial<UsageSessionOptions>) {
  const emit = vi.fn();
  const session = new UsageSession({
    emit,
    listAgents: () => [],
    getAgent: () => null,
    logger: pino({ level: "silent" }),
    ...overrides,
  });
  return { session, emit };
}

test("ReadCache serves a stored answer for the same key and token until the TTL ends", async () => {
  const cache = new ReadCache<number>(1000);
  const load = vi.fn(async () => 7);
  const token = {};
  expect(await cache.read("k", token, load)).toBe(7);
  expect(await cache.read("k", token, load)).toBe(7);
  expect(load).toHaveBeenCalledTimes(1);
  expect(await cache.read("other", token, load)).toBe(7);
  expect(await cache.read("k", {}, load)).toBe(7);
  expect(load).toHaveBeenCalledTimes(3);
  vi.advanceTimersByTime(1001);
  await cache.read("k", token, load);
  expect(load).toHaveBeenCalledTimes(4);
});

test("ReadCache joins concurrent loads, never stores failures and honors force and invalidate", async () => {
  const cache = new ReadCache<number>(1000);
  let release!: (value: number) => void;
  const load = vi.fn(
    () =>
      new Promise<number>((resolve) => {
        release = resolve;
      }),
  );
  const token = {};
  const a = cache.read("k", token, load);
  const b = cache.read("k", token, load);
  expect(load).toHaveBeenCalledTimes(1);
  release(1);
  expect(await Promise.all([a, b])).toEqual([1, 1]);

  const failing = vi.fn(async () => {
    throw new Error("boom");
  });
  await expect(cache.read("bad", token, failing)).rejects.toThrow("boom");
  await expect(cache.read("bad", token, failing)).rejects.toThrow("boom");
  expect(failing).toHaveBeenCalledTimes(2);

  const next = vi.fn(async () => 2);
  expect(await cache.read("k", token, next, { force: true })).toBe(2);
  expect(await cache.read("k", token, next)).toBe(2);
  expect(next).toHaveBeenCalledTimes(1);
  cache.invalidate();
  await cache.read("k", token, next);
  expect(next).toHaveBeenCalledTimes(2);

  // An answer still being built when the cache is invalidated is not stored.
  const resolvers: Array<(value: number) => void> = [];
  const slow = vi.fn(
    () =>
      new Promise<number>((resolve) => {
        resolvers.push(resolve);
      }),
  );
  const pending = cache.read("slow", token, slow);
  cache.invalidate();
  resolvers[0]!(9);
  await pending;
  const second = cache.read("slow", token, slow);
  resolvers[1]!(9);
  await second;
  expect(slow).toHaveBeenCalledTimes(2);
});

function savedFixture() {
  let manage = true;
  let config: object = { n: 0 };
  const listSavedUsage = vi.fn(async () => [entry("saved-connection:a")]);
  const listUsageReports = vi.fn(async () => [entry("fixture:x")]);
  const f = usage({
    canManage: () => manage,
    listSavedUsage,
    readToken: () => config,
    runtime: {
      listUsageReports,
      resolveUsageReference: async () => null,
      listLegacyUsage: async () => ({ fetchedAt: "t", providers: [] }),
    },
  });
  const list = (extra: object = {}) =>
    f.session.handleListReports({
      type: "usage.list_reports.request",
      requestId: `r${f.emit.mock.calls.length}`,
      ...extra,
    } as never);
  return {
    ...f,
    list,
    listSavedUsage,
    setManage: (value: boolean) => (manage = value),
    replaceConfig: () => (config = { n: 1 }),
  };
}

test("saved connection usage is shared for 30 seconds and rebuilt after the TTL", async () => {
  const f = savedFixture();
  await f.list();
  await f.list();
  await f.list();
  expect(f.listSavedUsage).toHaveBeenCalledTimes(1);
  for (const [message] of f.emit.mock.calls) {
    expect(message.payload.reports.map((r: { id: string }) => r.id)).toEqual([
      "fixture:x",
      "saved-connection:a",
    ]);
  }
  vi.advanceTimersByTime(USAGE_READ_CACHE_TTL_MS + 1);
  await f.list();
  expect(f.listSavedUsage).toHaveBeenCalledTimes(2);
});

test("a config change or a forced refresh rebuilds saved connection usage", async () => {
  const f = savedFixture();
  await f.list();
  f.replaceConfig();
  await f.list();
  expect(f.listSavedUsage).toHaveBeenCalledTimes(2);
  await f.list({ forceRefresh: true });
  expect(f.listSavedUsage).toHaveBeenCalledTimes(3);
  expect(f.listSavedUsage).toHaveBeenLastCalledWith(
    expect.objectContaining({ forceRefresh: true }),
  );
  await f.list();
  expect(f.listSavedUsage).toHaveBeenCalledTimes(3);
});

test("cached saved usage is never published without current owner authority", async () => {
  const f = savedFixture();
  await f.list();
  f.setManage(false);
  await f.list();
  const last = f.emit.mock.calls.at(-1)![0];
  expect(last.payload.reports.map((r: { id: string }) => r.id)).toEqual(["fixture:x"]);
  f.setManage(true);
  await f.list();
  expect(f.listSavedUsage).toHaveBeenCalledTimes(1);
});

test("different report scopes do not share a saved usage answer", async () => {
  const f = savedFixture();
  await f.list({ reportIds: ["fixture:x"] });
  await f.list({ reportIds: ["fixture:y"] });
  expect(f.listSavedUsage).toHaveBeenCalledTimes(2);
});

test("legacy provider usage is shared across polls, rebuilt after the TTL, and failures are not cached", async () => {
  const config = {};
  const listUsage = vi.fn(async () => ({
    fetchedAt: "2026-11-07T00:00:00.000Z",
    providers: [],
  }));
  const listLegacyUsage = vi.fn(async () => ({
    fetchedAt: "2026-11-07T00:00:01.000Z",
    providers: [],
  }));
  const { session, emit } = usage({
    readToken: () => config,
    legacyUsage: { listUsage },
    runtime: {
      listUsageReports: async () => [],
      resolveUsageReference: async () => null,
      listLegacyUsage,
    },
  });
  const poll = () =>
    session.handleLegacyList({ type: "provider.usage.list.request", requestId: "p" } as never);
  await Promise.all([poll(), poll(), poll()]);
  await poll();
  expect(listUsage).toHaveBeenCalledTimes(1);
  expect(listLegacyUsage).toHaveBeenCalledTimes(1);
  expect(emit).toHaveBeenCalledTimes(4);
  vi.advanceTimersByTime(USAGE_READ_CACHE_TTL_MS + 1);
  listLegacyUsage.mockRejectedValueOnce(new Error("down"));
  await poll();
  expect(emit.mock.calls.at(-1)![0]).toMatchObject({
    type: "rpc_error",
    payload: { code: "provider_usage_list_failed" },
  });
  await poll();
  expect(emit.mock.calls.at(-1)![0].type).toBe("provider.usage.list.response");
  expect(listLegacyUsage).toHaveBeenCalledTimes(3);
});

test("without a read token nothing is cached", async () => {
  const listUsage = vi.fn(async () => ({ fetchedAt: "t", providers: [] }));
  const { session } = usage({ legacyUsage: { listUsage } });
  const poll = () =>
    session.handleLegacyList({ type: "provider.usage.list.request", requestId: "p" } as never);
  await poll();
  await poll();
  expect(listUsage).toHaveBeenCalledTimes(2);
});
