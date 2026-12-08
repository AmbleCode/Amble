import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PluginClientRuntime } from "./evaluate";

const runtime = {
  paseo: {},
  people: { useAccount: () => ({}) },
  async rpc() {},
  openSettings() {},
  openScreen() {},
  openSurface() {},
  openPanel() {},
  addHeaderButton() {
    return { update() {}, remove() {} };
  },
  addComposerPill() {
    return { update() {}, remove() {} };
  },
} as unknown as PluginClientRuntime;

const bundle = (specifier: string) => `(function(require) {
  const module = { exports: {} };
  const mod = require(${JSON.stringify(specifier)});
  module.exports.default = function() { return function() { void mod; }; };
  return module.exports;
})`;

describe("plugin runtime modules", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("is unavailable until registered, and ensurePluginRuntimeModules makes it available without panels", async () => {
    const evaluate = await import("./evaluate");
    // Fresh module state: ensurePanelsRegistered() has never been called.
    expect(() =>
      evaluate.runPluginClientBundle(
        { serverId: "test-host", pluginId: "a" },
        bundle("@getpaseo/plugin/client/terminal-appearance"),
        runtime,
      ),
    ).toThrow(/not available in plugin client code/);

    const { ensurePluginRuntimeModules } = await import("./runtime-modules");
    ensurePluginRuntimeModules();
    ensurePluginRuntimeModules();
    for (const specifier of [
      "@getpaseo/plugin/client/terminal-appearance",
      "@lyre/plugin/client/terminal-appearance",
    ]) {
      expect(() =>
        evaluate.runPluginClientBundle(
          { serverId: "test-host", pluginId: "a" },
          bundle(specifier),
          runtime,
        ),
      ).not.toThrow();
    }
    expect(() =>
      evaluate.runPluginClientBundle(
        { serverId: "test-host", pluginId: "a" },
        bundle("@getpaseo/plugin/client/nope"),
        runtime,
      ),
    ).toThrow(/not available/);
  }, 120_000);
});
