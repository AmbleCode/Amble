import { afterEach, expect, test, vi } from "vitest";
import type { PluginHandlerContext, PluginServerContext } from "@amble/plugin/server";
import contribute from "./index.server.js";

const fixture = vi.hoisted(() => ({
  signals: [] as AbortSignal[],
  complete: null as (() => void) | null,
  fail: null as ((error: Error) => void) | null,
}));
vi.mock("./server/integrations/claude/runner.js", () => ({
  createRunner: (signal: AbortSignal) => {
    fixture.signals.push(signal);
    return async (_launch: unknown, args: string[]) => {
      if (args[0] === "--version") return { code: 0, stdout: "2.1.287" };
      return new Promise((resolve, reject) => {
        const aborted = () => reject(signal.reason);
        fixture.complete = () => {
          signal.removeEventListener("abort", aborted);
          resolve({ code: 0, stdout: '{"outcome":"ok"}' });
        };
        fixture.fail = (error) => {
          signal.removeEventListener("abort", aborted);
          reject(error);
        };
        signal.addEventListener("abort", aborted, { once: true });
        if (signal.aborted) aborted();
      });
    };
  },
}));
type Handler = (input: unknown, context: PluginHandlerContext) => Promise<unknown>;
const context = {
  paseo: { config: { get: async () => ({ config: { providers: {} } }) } },
} as unknown as PluginHandlerContext;
function setup(selectedContext = context) {
  const handlers = new Map<string, Handler>();
  const dispose = contribute({
    handle: (contract: { name: string }, handler: Handler) => handlers.set(contract.name, handler),
  } as unknown as PluginServerContext);
  return {
    dispose,
    change: () =>
      handlers.get("manage")!({ action: "install", id: "fixture@catalog" }, selectedContext),
  };
}
afterEach(() => {
  fixture.signals = [];
  fixture.complete = null;
  fixture.fail = null;
  vi.useRealTimers();
});

test("loading the bundled plugin registers handlers without starting Claude", () => {
  const { dispose } = setup();
  expect(fixture.signals).toEqual([]);
  dispose();
});

test("only one mutation runs on a host and the slot is released after success", async () => {
  const { dispose, change } = setup();
  try {
    const first = change();
    await vi.waitFor(() => expect(fixture.complete).not.toBeNull());
    await expect(change()).rejects.toThrow("CLAUDE_MODS_BUSY");
    fixture.complete!();
    await expect(first).resolves.toEqual({ changed: true });
    fixture.complete = null;
    const next = change();
    await vi.waitFor(() => expect(fixture.complete).not.toBeNull());
    fixture.complete!();
    await expect(next).resolves.toEqual({ changed: true });
  } finally {
    dispose();
  }
});

test("the whole mutation has one deadline below the host RPC timeout", async () => {
  vi.useFakeTimers();
  const { dispose, change } = setup();
  const pending = change();
  const rejected = expect(pending).rejects.toThrow("CLAUDE_MODS_TIMEOUT");
  await vi.advanceTimersByTimeAsync(25_000);
  await rejected;
  expect(fixture.signals[0]?.aborted).toBe(true);
  dispose();
});

test("plugin disposal aborts in-progress mutations", async () => {
  const { dispose, change } = setup();
  const pending = change();
  const rejected = expect(pending).rejects.toThrow("CLAUDE_MODS_UNAVAILABLE");
  await vi.waitFor(() => expect(fixture.complete).not.toBeNull());
  dispose();
  await rejected;
  expect(fixture.signals[0]?.aborted).toBe(true);
});

test("a stalled public config request cannot outlive the operation deadline", async () => {
  vi.useFakeTimers();
  const stalled = {
    paseo: { config: { get: () => new Promise(() => {}) } },
  } as unknown as PluginHandlerContext;
  const { dispose, change } = setup(stalled);
  const rejected = expect(change()).rejects.toThrow("CLAUDE_MODS_TIMEOUT");
  await vi.advanceTimersByTimeAsync(25_000);
  await rejected;
  expect(fixture.signals).toEqual([]);
  dispose();
});

test("unconfirmed descendant cleanup blocks another mutation until the plugin manager is reloaded", async () => {
  const { dispose, change } = setup();
  const first = change();
  const rejected = expect(first).rejects.toThrow("CLAUDE_MODS_CLEANUP_UNCONFIRMED");
  await vi.waitFor(() => expect(fixture.fail).not.toBeNull());
  fixture.fail!(new Error("CLAUDE_MODS_CLEANUP_UNCONFIRMED: The result is unknown."));
  await rejected;
  await expect(change()).rejects.toThrow("CLAUDE_MODS_CLEANUP_UNCONFIRMED");
  expect(fixture.signals).toHaveLength(1);
  dispose();
});
