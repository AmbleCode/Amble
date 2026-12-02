import { expect, test, vi } from "vitest";

test("logout fences admission immediately and a subsequent login waits for cleanup", async () => {
  vi.resetModules();
  const lifecycle = await import("./pairing-lifecycle");
  let resolve!: () => void;
  const cleanup = vi.fn(
    () =>
      new Promise<void>((done) => {
        resolve = done;
      }),
  );
  lifecycle.registerAccountPairingCleanup(cleanup);
  const previous = lifecycle.getAccountPairingGeneration();
  const pending = lifecycle.clearAccountPairings();
  expect(lifecycle.getAccountPairingGeneration()).toBe(previous + 1);
  await vi.waitFor(() => expect(cleanup).toHaveBeenCalledOnce());
  let ready = false;
  void lifecycle.waitForAccountPairingCleanup().then(() => {
    ready = true;
    return undefined;
  });
  expect(ready).toBe(false);
  resolve();
  await pending;
  expect(ready).toBe(true);
});
