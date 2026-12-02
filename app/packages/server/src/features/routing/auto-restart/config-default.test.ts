import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { MutableDaemonConfigSchema } from "@getpaseo/protocol/messages";
import { DaemonConfigStore } from "../../../server/daemon-config-store.js";
import { loadPersistedConfig } from "../../../server/persisted-config.js";

/**
 * Auto Restart is opt-in (ADR-0372). The store test lives with the feature.
 */
test("Auto Restart is off until the owner turns it on, and a saved choice is kept", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "amble-auto-restart-opt-in-"));
  try {
    const initial = MutableDaemonConfigSchema.parse({
      mcp: { injectIntoAgents: false },
      relay: { enabled: false },
    });
    const store = new DaemonConfigStore(home, initial);
    expect(store.get().autoRestart).toBe(false);
    expect(loadPersistedConfig(home).daemon?.autoRestart).toBeUndefined();

    // Saving some other setting must not record a choice the owner never made.
    await store.patch({ loadOnlyVisibleChats: true });
    expect(loadPersistedConfig(home).daemon?.autoRestart).toBeUndefined();
    expect(new DaemonConfigStore(home, initial).get().autoRestart).toBe(false);

    await store.patch({ autoRestart: true });
    expect(loadPersistedConfig(home).daemon?.autoRestart).toBe(true);
    const restarted = new DaemonConfigStore(home, initial);
    expect(restarted.get().autoRestart).toBe(true);

    // An explicit off is a saved choice too, not a return to "never set".
    await restarted.patch({ autoRestart: false });
    expect(loadPersistedConfig(home).daemon?.autoRestart).toBe(false);
    expect(new DaemonConfigStore(home, initial).get().autoRestart).toBe(false);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
