import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { MutableDaemonConfigSchema } from "@getpaseo/protocol/messages";
import { DaemonConfigStore } from "./daemon-config-store.js";
import { loadPersistedConfig } from "./persisted-config.js";

test("new worktree folder persists on the host and applies live", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "amble-worktree-directory-setting-"));
  try {
    const initial = MutableDaemonConfigSchema.parse({
      mcp: { injectIntoAgents: false },
      relay: { enabled: false },
    });
    const store = new DaemonConfigStore(home, initial);
    expect(store.get().worktreeDirectory).toBe("");
    expect(loadPersistedConfig(home).daemon?.worktreeDirectory).toBeUndefined();

    // Saving an unrelated setting must not record a worktree folder the owner never chose.
    await store.patch({ loadOnlyVisibleChats: true });
    expect(loadPersistedConfig(home).daemon?.worktreeDirectory).toBeUndefined();
    expect(new DaemonConfigStore(home, initial).get().worktreeDirectory).toBe("");

    await store.patch({ worktreeDirectory: "../{repo}-worktrees/{branch}" });
    expect(loadPersistedConfig(home).daemon?.worktreeDirectory).toBe(
      "../{repo}-worktrees/{branch}",
    );
    expect(new DaemonConfigStore(home, initial).get().worktreeDirectory).toBe(
      "../{repo}-worktrees/{branch}",
    );

    await new DaemonConfigStore(home, initial).patch({ worktreeDirectory: "" });
    expect(loadPersistedConfig(home).daemon?.worktreeDirectory).toBe("");
    expect(new DaemonConfigStore(home, initial).get().worktreeDirectory).toBe("");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
