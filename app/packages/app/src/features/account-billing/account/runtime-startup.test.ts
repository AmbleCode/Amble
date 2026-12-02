import { expect, test, vi } from "vitest";

vi.mock("@/desktop/host", () => ({ getDesktopHost: () => null }));
// Loading the UI barrel during account initialization re-enters signed-in.ts
// and reads its const exports before initialization in Metro's full app graph.
vi.mock("@/features/host-presence/host-wake", () => {
  throw new Error("Account startup must not load the wake UI barrel");
});

test("web account initializes with the real wake lifecycle without loading wake UI", async () => {
  const account = await import("./runtime.web");
  const lifecycle = await import("@/features/host-presence/host-wake/runtime/index");
  expect(account.getAccountBridge()).toBeDefined();
  expect(
    account.isAccountSessionCurrent("unsigned-user", account.getAccountSessionGeneration()),
  ).toBe(false);
  // No mount exists at startup. The actual registry accepts both lifecycle
  // notifications without creating a connection or granting signed-in access.
  expect(() => lifecycle.clearHostWakeGrants()).not.toThrow();
  expect(() => lifecycle.rearmHostWakeSync()).not.toThrow();
});
