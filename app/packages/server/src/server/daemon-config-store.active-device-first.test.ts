import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { MutableDaemonConfigSchema } from "@getpaseo/protocol/messages";
import { DaemonConfigStore } from "./daemon-config-store.js";
import { loadPersistedConfig } from "./persisted-config.js";

test("Notify the device you're using first is off until the owner turns it on and persists", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "amble-active-device-first-setting-"));
  try {
    const initial = MutableDaemonConfigSchema.parse({
      mcp: { injectIntoAgents: false },
      relay: { enabled: false },
    });
    const store = new DaemonConfigStore(home, initial);
    expect(store.get().notifyActiveClientFirst).toBe(false);
    expect(loadPersistedConfig(home).daemon?.notifyActiveClientFirst).toBeUndefined();

    // Saving an unrelated setting must not record a choice the owner never made.
    await store.patch({ loadOnlyVisibleChats: true });
    expect(loadPersistedConfig(home).daemon?.notifyActiveClientFirst).toBeUndefined();
    expect(new DaemonConfigStore(home, initial).get().notifyActiveClientFirst).toBe(false);

    await store.patch({ notifyActiveClientFirst: true });
    expect(loadPersistedConfig(home).daemon?.notifyActiveClientFirst).toBe(true);
    expect(new DaemonConfigStore(home, initial).get().notifyActiveClientFirst).toBe(true);

    await new DaemonConfigStore(home, initial).patch({ notifyActiveClientFirst: false });
    expect(loadPersistedConfig(home).daemon?.notifyActiveClientFirst).toBe(false);
    expect(new DaemonConfigStore(home, initial).get().notifyActiveClientFirst).toBe(false);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
