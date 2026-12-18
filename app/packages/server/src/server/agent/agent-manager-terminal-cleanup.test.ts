import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  AgentTerminalTracker,
  type AgentTerminalDisposalManager,
  type TrackedAgentTerminal,
} from "../../features/agent-tools/agent-terminal-cleanup.js";
import { createTestLogger } from "../../test-utils/test-logger.js";
import { createTestAgentClients } from "../test-utils/fake-agent-client.js";
import { AgentManager } from "./agent-manager.js";
import { AgentStorage } from "./agent-storage.js";

function createFakeTerminal(id: string): TrackedAgentTerminal & { kill: ReturnType<typeof vi.fn> } {
  return {
    id,
    kill: vi.fn(),
    onExit: () => () => {},
  };
}

describe("AgentManager terminal lifecycle cleanup", () => {
  const roots: string[] = [];

  afterEach(async () => {
    await Promise.all(roots.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  test("preserves agent terminals on reload, provider switch, and unload, and disposes them only on close or archive", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "amble-agent-term-lifecycle-"));
    roots.push(root);

    let nowMs = 1_000_000;
    const logger = createTestLogger();
    const storage = new AgentStorage(path.join(root, "agents"), logger);
    await storage.initialize();

    const tracker = new AgentTerminalTracker();
    const termSwitchReloadUnload = createFakeTerminal("term-survive");
    const termAfterArchive = createFakeTerminal("term-after-unload-archive");
    const killTerminalAndWait = vi.fn().mockResolvedValue(undefined);
    const terminalManager: AgentTerminalDisposalManager = {
      getTerminal: (id) =>
        [termSwitchReloadUnload, termAfterArchive].find((entry) => entry.id === id),
      killTerminalAndWait,
    };

    const clients = createTestAgentClients(["claude", "codex"]);
    const manager = new AgentManager({
      clients,
      registry: storage,
      idleRuntimeClock: () => nowMs,
      idleRuntimeHasExternalWork: () => false,
      idleRuntimeScheduleGuard: async () => () => true,
      onAgentClosedOrArchived: (agentId) => tracker.disposeForAgent(agentId, terminalManager),
      logger,
    });

    // Unload releases a runtime only when its session reports that doing so is safe.
    const allowUnload = (id: string) =>
      Object.assign(manager.getAgent(id)!.session!, {
        getIdleRuntimeReleaseSafety: async () => "safe" as const,
      });

    const closeTargetId = "00000000-0000-4000-8000-000000000701";
    const archiveTargetId = "00000000-0000-4000-8000-000000000702";

    try {
      await manager.createAgent({ provider: "claude", cwd: root }, closeTargetId, {});
      tracker.track(closeTargetId, termSwitchReloadUnload);

      // 1. Reload / context refresh must NOT kill agent terminals.
      await manager.renewAgentContext(closeTargetId, {}, () => {});
      expect(killTerminalAndWait).not.toHaveBeenCalled();
      expect(tracker.listForAgent(closeTargetId)).toEqual(["term-survive"]);

      // 2. Provider switch must NOT kill agent terminals.
      await manager.switchAgentProvider(closeTargetId, {
        toProvider: "codex",
        prompt: "Continue work",
        messageId: "msg-switch",
      });
      expect(killTerminalAndWait).not.toHaveBeenCalled();
      expect(tracker.listForAgent(closeTargetId)).toEqual(["term-survive"]);

      // 3. Explicit / idle unload must NOT kill agent terminals.
      allowUnload(closeTargetId);
      nowMs += 60 * 60 * 1000;
      const unloaded = await manager.unloadAgent(closeTargetId, () => {}, "user");
      expect(unloaded).toBe(true);
      expect(killTerminalAndWait).not.toHaveBeenCalled();
      expect(tracker.listForAgent(closeTargetId)).toEqual(["term-survive"]);

      // 4. Explicit close MUST dispose tracked agent terminals (even after unload).
      await manager.closeAgent(closeTargetId);
      expect(killTerminalAndWait).toHaveBeenCalledTimes(1);
      expect(killTerminalAndWait).toHaveBeenCalledWith("term-survive");
      expect(tracker.listForAgent(closeTargetId)).toEqual([]);

      // 5. Archiving (live or after unload) MUST dispose tracked agent terminals.
      await manager.createAgent({ provider: "claude", cwd: root }, archiveTargetId, {});
      tracker.track(archiveTargetId, termAfterArchive);
      allowUnload(archiveTargetId);
      nowMs += 60 * 60 * 1000;
      expect(await manager.unloadAgent(archiveTargetId, () => {}, "user")).toBe(true);
      expect(killTerminalAndWait).toHaveBeenCalledTimes(1);

      await manager.archiveAgent(archiveTargetId);
      expect(killTerminalAndWait).toHaveBeenCalledTimes(2);
      expect(killTerminalAndWait).toHaveBeenCalledWith("term-after-unload-archive");
      expect(tracker.listForAgent(archiveTargetId)).toEqual([]);

      // 6. Daemon shutdown closes every agent and must NOT kill agent terminals.
      await manager.createAgent({ provider: "claude", cwd: root }, closeTargetId, {});
      tracker.track(closeTargetId, termSwitchReloadUnload);
      manager.prepareForShutdown();
      await manager.closeAgent(closeTargetId);
      expect(killTerminalAndWait).toHaveBeenCalledTimes(2);
      expect(tracker.listForAgent(closeTargetId)).toEqual(["term-survive"]);
    } finally {
      await manager.closeAgent(closeTargetId).catch(() => undefined);
      await manager.closeAgent(archiveTargetId).catch(() => undefined);
      await manager.flush().catch(() => undefined);
      await storage.flush().catch(() => undefined);
    }
  });
});
