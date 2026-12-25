import path from "node:path";
import { expect, test, vi } from "vitest";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { createTestAgentClients } from "../../test-utils/fake-agent-client.js";
import { createProviderSnapshotManagerStub } from "../../test-utils/session-stubs.js";
import { AgentManager } from "../agent-manager.js";
import { AgentStorage } from "../agent-storage.js";
import { createAgentCommand } from "./create.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

test.each(["session", "mcp"] as const)(
  "rechecks %s creation authority after awaited readiness and retains the created agent",
  async (kind) => {
    const directory = await createTempDir("multitask-ready-authority-", { cleanup: "manual" });
    const logger = createTestLogger();
    const storage = new AgentStorage(path.join(directory, "agents"), logger);
    const started = vi.fn();
    const manager = new AgentManager({
      clients: createTestAgentClients({ onStartTurn: started }),
      registry: storage,
      logger,
    });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let readyId: string | undefined;
    let authorized = true;
    const assertCanRun = () => {
      if (!authorized) throw new Error("DEVELOPER_ACCESS_REVOKED");
    };
    try {
      const creation = createAgentCommand(
        {
          agentManager: manager,
          agentStorage: storage,
          logger,
          providerSnapshotManager: createProviderSnapshotManagerStub().manager,
        },
        kind === "mcp"
          ? {
              kind: "mcp",
              provider: "codex",
              title: "Awaited journal",
              cwd: directory,
              workspaceId: "approved",
              owner: { kind: "device", principalId: "developer" },
              initialPrompt: "Do not run after revocation",
              background: true,
              subscribe: false,
              assertCanRun,
              onCreated: async ({ agentId }) => {
                readyId = agentId;
                await gate;
              },
            }
          : {
              kind: "session",
              config: { provider: "codex", cwd: directory },
              workspaceId: "approved",
              owner: { kind: "device", principalId: "developer" },
              initialPrompt: "Do not run after revocation",
              labels: {},
              provisionalTitle: null,
              firstAgentContext: {},
              assertCanRun,
              buildSessionConfig: async (config) => ({ sessionConfig: config }),
              onAgentReady: async (agent) => {
                readyId = agent.id;
                await gate;
              },
            },
      );
      const rejected = expect(creation).rejects.toThrow("DEVELOPER_ACCESS_REVOKED");
      await vi.waitFor(() => expect(readyId).toBeDefined());
      authorized = false;
      release();
      await rejected;
      expect(started).not.toHaveBeenCalled();
      expect(manager.getAgent(readyId!)).not.toBeNull();
      await storage.flush();
      expect(
        (await new AgentStorage(path.join(directory, "agents"), logger).get(readyId!))?.owner,
      ).toEqual({ kind: "device", principalId: "developer" });
    } finally {
      release();
      manager.prepareForShutdown();
      await Promise.all(manager.listAgents().map((agent) => manager.closeAgent(agent.id)));
      await manager.flushForShutdown();
      await storage.flush();
      await removeTempDir(directory);
    }
  },
);
