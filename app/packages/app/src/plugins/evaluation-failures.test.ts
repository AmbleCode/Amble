import { afterEach, expect, it, vi } from "vitest";
import { PluginEvaluationFailures, unsupportedPluginRuntime } from "./evaluation-failures";

afterEach(() => vi.restoreAllMocks());

it("holds deterministic failures by exact content and version and warns once", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const debug = vi.spyOn(console, "debug").mockImplementation(() => {});
  const cache = new PluginEvaluationFailures(() => 0);
  const identity = { bundle: "first", version: "1" };
  cache.record("host/plugin", identity, new EvalError("unsafe-eval"));
  expect(cache.skip("host/plugin", identity)).toBe(true);
  expect(cache.skip("host/plugin", identity)).toBe(true);
  expect(warn).toHaveBeenCalledTimes(1);
  expect(debug).toHaveBeenLastCalledWith(expect.any(String), { skippedCount: 2, attempts: 1 });
  expect(cache.skip("host/plugin", { ...identity, bundle: "edited" })).toBe(false);
  cache.record("host/plugin", identity, new Error("invalid"));
  expect(cache.skip("host/plugin", { ...identity, version: "2" })).toBe(false);
  cache.record("host/plugin", identity, new Error("invalid"));
  cache.delete("host/plugin");
  expect(cache.skip("host/plugin", identity)).toBe(false);
});

it("backs off only transient classes and recovers without timers", () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "debug").mockImplementation(() => {});
  let now = 0;
  const cache = new PluginEvaluationFailures(() => now);
  const identity = { bundle: "first", version: "1" };
  const error = Object.assign(new Error("connection failed"), { name: "NetworkError" });
  cache.record("host/plugin", identity, error);
  now = 999;
  expect(cache.skip("host/plugin", identity)).toBe(true);
  now = 1000;
  expect(cache.skip("host/plugin", identity)).toBe(false);
  cache.record("host/plugin", identity, error);
  now = 2999;
  expect(cache.skip("host/plugin", identity)).toBe(true);
  now = 3000;
  expect(cache.skip("host/plugin", identity)).toBe(false);
  cache.record("host/plugin", identity, new TypeError("network unavailable in code"));
  now = 1_000_000;
  expect(cache.skip("host/plugin", identity)).toBe(true);
});

it("projects a stable unsupported status for CSP evaluation failures", () => {
  expect(
    unsupportedPluginRuntime(new EvalError("unsafe-eval violates Content Security Policy")),
  ).toBe(true);
  expect(unsupportedPluginRuntime(new Error("unsafe-eval"))).toBe(false);
});
