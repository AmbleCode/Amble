import { afterEach, describe, expect, test, vi } from "vitest";
import { inspectCodexIdleRuntime, trackCodexRuntimeRequests } from "./idle-runtime.js";
const terminal = { processId: "42", itemId: "command", command: "server", cwd: "/workspace" };

function fixture(overrides: Record<string, unknown> = {}) {
  const read = vi.fn(async (method: string, params?: unknown, timeout?: number) => {
    expect(timeout).toBeGreaterThan(0);
    expect(timeout).toBeLessThanOrEqual(2_000);
    if (method in overrides) {
      const value = overrides[method];
      if (value instanceof Error) throw value;
      return typeof value === "function" ? value(params) : value;
    }
    if (method === "thread/loaded/list") return { data: ["root"], nextCursor: null };
    if (method === "thread/read")
      return {
        thread: { id: (params as { threadId: string }).threadId, status: { type: "idle" } },
      };
    if (method === "thread/goal/get") return { goal: null };
    if (method === "thread/backgroundTerminals/list") return { data: [], nextCursor: null };
    throw new Error(`Unexpected mutation ${method}`);
  });
  const unchanged = vi.fn(() => true);
  return { read, unchanged, threadId: "root", knownChildThreadIds: [] as string[] };
}

describe("Codex idle runtime inspection", () => {
  afterEach(() => vi.useRealTimers());
  test.each(["paused", "complete"])("accepts a validated inactive goal %s", async (status) => {
    expect(
      await inspectCodexIdleRuntime(
        fixture({ "thread/goal/get": { goal: { threadId: "root", objective: "Work", status } } }),
      ),
    ).toBe("safe");
  });
  test("missing goal metadata and contradictory idle status are unknown", async () => {
    expect(
      await inspectCodexIdleRuntime(
        fixture({ "thread/goal/get": { goal: { threadId: "root", status: "complete" } } }),
      ),
    ).toBe("unknown");
    expect(
      await inspectCodexIdleRuntime(
        fixture({
          "thread/read": {
            thread: { id: "root", status: { type: "idle", activeFlags: ["waitingOnApproval"] } },
          },
        }),
      ),
    ).toBe("unknown");
  });
  test("bounds total inspection time even when individual read responses arrive", async () => {
    vi.useFakeTimers();
    const options = fixture();
    const original = options.read.getMockImplementation()!;
    options.read.mockImplementation(async (...args) => {
      const response = await original(...args);
      vi.setSystemTime(Date.now() + 10_001);
      return response;
    });
    expect(await inspectCodexIdleRuntime(options)).toBe("unknown");
  });
  test("a response delivered beyond the final read deadline cannot qualify", async () => {
    vi.useFakeTimers();
    const options = fixture();
    const original = options.read.getMockImplementation()!;
    options.read.mockImplementation(async (...args) => {
      const response = await original(...args);
      if (args[0] === "thread/backgroundTerminals/list") vi.setSystemTime(Date.now() + 10_001);
      return response;
    });
    expect(await inspectCodexIdleRuntime(options)).toBe("unknown");
  });
  test("bounds loaded thread enumeration size", async () => {
    expect(
      await inspectCodexIdleRuntime(
        fixture({
          "thread/loaded/list": {
            data: Array.from({ length: 65 }, (_, index) => String(index)),
            nextCursor: null,
          },
        }),
      ),
    ).toBe("unknown");
  });
  test("proves ordinary idle using only bounded read-only calls", async () => {
    const options = fixture();
    expect(await inspectCodexIdleRuntime(options)).toBe("safe");
    expect(options.read.mock.calls.map(([method]) => method)).toEqual([
      "thread/loaded/list",
      "thread/read",
      "thread/goal/get",
      "thread/backgroundTerminals/list",
    ]);
  });
  test.each([
    "thread/loaded/list",
    "thread/read",
    "thread/goal/get",
    "thread/backgroundTerminals/list",
  ])("retains runtime when %s is unsupported or errors", async (method) => {
    expect(
      await inspectCodexIdleRuntime(fixture({ [method]: new Error("Unsupported method") })),
    ).toBe("unknown");
  });
  test.each([
    ["thread/loaded/list", { data: ["other"] }],
    ["thread/loaded/list", { data: [123] }],
    ["thread/read", { thread: { id: "other", status: { type: "idle" } } }],
    ["thread/read", { thread: { id: "root" } }],
    ["thread/read", { thread: { id: "root", status: { type: "systemError" } } }],
    ["thread/goal/get", {}],
    ["thread/goal/get", { goal: { threadId: "root", status: "newStatus" } }],
    ["thread/backgroundTerminals/list", { data: [] }],
    ["thread/backgroundTerminals/list", { data: [{}], nextCursor: null }],
    ["thread/read", { thread: { id: "root", status: { type: "active" } } }],
    ["thread/goal/get", { goal: { threadId: "root", status: "active" } }],
  ])("fails closed on malformed %s", async (method, response) => {
    expect(await inspectCodexIdleRuntime(fixture({ [method as string]: response }))).toBe(
      "unknown",
    );
  });
  test("retains a background terminal after the foreground turn completed", async () => {
    expect(
      await inspectCodexIdleRuntime(
        fixture({
          "thread/backgroundTerminals/list": { data: [terminal], nextCursor: null },
        }),
      ),
    ).toBe("busy");
  });
  test("retains an active goal on an idle thread", async () => {
    expect(
      await inspectCodexIdleRuntime(
        fixture({
          "thread/goal/get": { goal: { threadId: "root", objective: "Work", status: "active" } },
        }),
      ),
    ).toBe("busy");
  });
  test("checks native children, including paginated loaded enumeration", async () => {
    const options = fixture({
      "thread/loaded/list": (params: { cursor?: string }) =>
        params.cursor
          ? { data: ["child"], nextCursor: null }
          : { data: ["root"], nextCursor: "next" },
      "thread/read": (params: { threadId: string }) => ({
        thread: {
          id: params.threadId,
          status: { type: params.threadId === "child" ? "active" : "idle", activeFlags: [] },
        },
      }),
    });
    expect(await inspectCodexIdleRuntime(options)).toBe("busy");
    expect(options.read).toHaveBeenCalledWith(
      "thread/read",
      { threadId: "child", includeTurns: false },
      expect.any(Number),
    );
  });
  test("checks child background work even when all turns are idle", async () => {
    const options = fixture({
      "thread/loaded/list": { data: ["root", "child"], nextCursor: null },
      "thread/backgroundTerminals/list": (params: { threadId: string }) => ({
        data: params.threadId === "child" ? [terminal] : [],
        nextCursor: null,
      }),
    });
    expect(await inspectCodexIdleRuntime(options)).toBe("busy");
  });
  test("checks known unloaded descendants without resuming them", async () => {
    const options = fixture({
      "thread/read": (params: { threadId: string }) => ({
        thread: {
          id: params.threadId,
          status: { type: params.threadId === "child" ? "notLoaded" : "idle" },
        },
      }),
    });
    options.knownChildThreadIds = ["child"];
    expect(await inspectCodexIdleRuntime(options)).toBe("safe");
    expect(options.read).not.toHaveBeenCalledWith(
      "thread/backgroundTerminals/list",
      expect.objectContaining({ threadId: "child" }),
      expect.anything(),
    );
  });
  test("follows background-terminal pagination instead of treating an empty first page as idle", async () => {
    const options = fixture({
      "thread/backgroundTerminals/list": (params: { cursor?: string }) =>
        params.cursor ? { data: [terminal], nextCursor: null } : { data: [], nextCursor: "next" },
    });
    expect(await inspectCodexIdleRuntime(options)).toBe("busy");
  });
  test.each(["thread/loaded/list", "thread/backgroundTerminals/list"])(
    "bounds repeating pagination for %s",
    async (method) => {
      const options = fixture({
        [method]: { data: method === "thread/loaded/list" ? ["root"] : [], nextCursor: "repeat" },
      });
      expect(await inspectCodexIdleRuntime(options)).toBe("unknown");
      expect(options.read.mock.calls.length).toBeLessThan(10);
    },
  );
  test("invalidates proof when activity arrives during the final read", async () => {
    const options = fixture();
    options.unchanged
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(true)
      .mockReturnValue(false);
    expect(await inspectCodexIdleRuntime(options)).toBe("unknown");
  });
});

test("request tracking accounts for pending and transient completed work without counting probe reads", async () => {
  let finish!: (value: unknown) => void;
  const client = {
    request: vi.fn(
      () =>
        new Promise<unknown>((resolve) => {
          finish = resolve;
        }),
    ),
  };
  const tracker = trackCodexRuntimeRequests(client);
  const pending = client.request();
  expect(tracker.snapshot()).toEqual({ pending: 1, generation: 1 });
  finish({});
  await pending;
  expect(tracker.snapshot()).toEqual({ pending: 0, generation: 2 });
  const probe = tracker.read("thread/read");
  expect(tracker.snapshot()).toEqual({ pending: 0, generation: 2 });
  finish({});
  await probe;
  tracker.activity();
  expect(tracker.snapshot()).toEqual({ pending: 0, generation: 3 });
});
