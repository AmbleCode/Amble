import { expect, test, vi } from "vitest";
import type pino from "pino";
import { StoreSubmissionSession } from "./session.js";
import { fixture } from "../../features/native-builds/native-artifact-export/test-fixture.js";
test("new export port retains incumbent options.allowed and current binding before any runner", async () => {
  const f = await fixture();
  const runOwned = vi.fn();
  try {
    const session = new StoreSubmissionSession({
      host: { emit() {} },
      logger: { error: vi.fn() } as unknown as pino.Logger,
      allowed: () => false,
    });
    const port = session.createIosArtifactExportPort({
      assertAuthorized: async () => {},
      current: () => true,
      signal: f.controller.signal,
      runOwned,
    });
    await expect(port.inspect(f.context)).rejects.toThrow("NATIVE_EXPORT_DENIED");
    expect(runOwned).not.toHaveBeenCalled();
    session.dispose();
  } finally {
    await f.close();
  }
});
test("late allowed withdrawal is rechecked after original authorization awaits", async () => {
  const f = await fixture();
  let allowed = true;
  const runOwned = vi.fn();
  try {
    const session = new StoreSubmissionSession({
      host: { emit() {} },
      logger: { error: vi.fn() } as unknown as pino.Logger,
      allowed: () => allowed,
    });
    const port = session.createIosArtifactExportPort({
      assertAuthorized: async () => {
        allowed = false;
      },
      current: () => true,
      signal: f.controller.signal,
      runOwned,
    });
    await expect(port.inspect(f.context)).rejects.toThrow("NATIVE_EXPORT_DENIED");
    expect(runOwned).not.toHaveBeenCalled();
    session.dispose();
  } finally {
    await f.close();
  }
});
