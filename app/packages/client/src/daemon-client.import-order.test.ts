import { beforeEach, expect, test, vi } from "vitest";

// Both modules are published entry points of their own. Each has to load without
// daemon-client.js having been imported first, so every test starts from an empty registry.
beforeEach(() => {
  vi.resetModules();
});

test("the client core entry point loads on its own", async () => {
  const core = await import("./daemon-client-core.js");
  expect(core.DaemonClientCore).toBeTypeOf("function");
});

test("the lean entry point loads on its own", async () => {
  const lean = await import("./node/lean.js");
  expect(lean.createLeanHostClient).toBeTypeOf("function");
});
