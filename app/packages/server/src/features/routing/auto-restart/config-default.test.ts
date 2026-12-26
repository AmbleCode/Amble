import { expect, test } from "vitest";
import { MutableDaemonConfigSchema } from "@getpaseo/protocol/messages";
import { DaemonConfigStore } from "../../../server/daemon-config-store.js";
import { loadPersistedConfig } from "../../../server/persisted-config.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

/**
 * Auto Restart is opt-in (ADR-0372). The store test lives with the feature.
 */
test("Auto Restart is off until the owner turns it on, and a saved choice is kept", async () => {
  const home = createTempDirSync("amble-auto-restart-opt-in-", { cleanup: "manual" });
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
    removeTempDirSync(home);
  }
});

test("When a limit is hit has no choice until the owner makes one, and a saved choice is kept", async () => {
  const home = createTempDirSync("amble-limit-policy-", { cleanup: "manual" });
  try {
    const initial = MutableDaemonConfigSchema.parse({
      mcp: { injectIntoAgents: false },
      relay: { enabled: false },
    });
    const store = new DaemonConfigStore(home, initial);
    // Reported empty, so the app knows the host supports it.
    expect(store.get().whenUsageRunsOut).toEqual({});

    await store.patch({ autoRestart: true });
    expect(loadPersistedConfig(home).daemon?.whenUsageRunsOut).toBeUndefined();

    await store.patch({ whenUsageRunsOut: { default: "wait", workspaces: { "ws-1": "ask" } } });
    expect(loadPersistedConfig(home).daemon?.whenUsageRunsOut).toEqual({
      default: "wait",
      workspaces: { "ws-1": "ask" },
    });
    expect(new DaemonConfigStore(home, initial).get().whenUsageRunsOut).toEqual({
      default: "wait",
      workspaces: { "ws-1": "ask" },
    });

    // The whole choice is replaced, so a workspace choice can be removed.
    await store.patch({ whenUsageRunsOut: { default: "switch-then-wait" } });
    expect(new DaemonConfigStore(home, initial).get().whenUsageRunsOut).toEqual({
      default: "switch-then-wait",
    });

    // Back to no choice at all.
    await store.patch({ whenUsageRunsOut: {} });
    expect(store.get().whenUsageRunsOut).toEqual({});
    expect(new DaemonConfigStore(home, initial).get().whenUsageRunsOut).toEqual({});
  } finally {
    removeTempDirSync(home);
  }
});
