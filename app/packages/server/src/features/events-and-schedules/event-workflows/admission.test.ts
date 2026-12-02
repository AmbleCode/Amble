import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, test, vi } from "vitest";
import { AgentManager } from "../../../server/agent/agent-manager.js";
import { AgentStorage } from "../../../server/agent/agent-storage.js";
import { startCreatedAgentInitialPrompt } from "../../../server/agent/agent-prompt.js";
import { createTestAgentClients } from "../../../server/test-utils/fake-agent-client.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";

test("actual manager async final-admission fence denies revocation while pending before a fake provider first turn", async () => {
  const directory = mkdtempSync(join(tmpdir(), "amble-workflow-admission-"));
  const logger = createTestLogger();
  const registry = new AgentStorage(directory, logger);
  const providerStart = vi.fn();
  const manager = new AgentManager({
    clients: createTestAgentClients({ onStartTurn: providerStart }),
    registry,
    logger,
  });
  try {
    const agent = await manager.createAgent(
      { provider: "codex", model: "gpt-5.4-mini", cwd: directory },
      undefined,
      { workspaceId: "workspace" },
    );
    let release!: () => void;
    let revoked = false;
    const admission = vi.fn(async () => {
      await new Promise<void>((done) => {
        release = done;
      });
      if (revoked) throw new Error("event_workflow_denied");
    });
    const run = startCreatedAgentInitialPrompt({
      agentManager: manager,
      agentId: agent.id,
      prompt: "Synthetic bounded first turn",
      logger,
      runOptions: { assertAdmissionCurrent: admission },
    });
    const settled = run.then(
      () => null,
      (error: unknown) => error,
    );
    await vi.waitFor(() => expect(admission).toHaveBeenCalledOnce());
    revoked = true;
    release();
    expect(String(await settled)).toContain("event_workflow_denied");
    expect(providerStart).not.toHaveBeenCalled();
  } finally {
    await Promise.all(manager.listAgents().map((agent) => manager.closeAgent(agent.id)));
    await manager.flushForShutdown();
    await registry.flush();
    rmSync(directory, { recursive: true, force: true });
  }
});
