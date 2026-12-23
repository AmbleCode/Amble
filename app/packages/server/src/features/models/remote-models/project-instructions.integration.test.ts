import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { AgentManager } from "../../../server/agent/agent-manager.js";
import { AgentStorage } from "../../../server/agent/agent-storage.js";
import {
  RemoteAgentClient,
  type RemoteAgentCompletionRequest,
} from "../../../server/agent/providers/remote/index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

test("the existing project Design.md path reaches remote inference without granting authority", async () => {
  const root = await createTempDir("amble-remote-design-", { cleanup: "manual" });
  const logger = createTestLogger();
  const storage = new AgentStorage(join(root, ".agents"), logger);
  const complete = vi.fn(async (_request: RemoteAgentCompletionRequest) => ({
    text: "Ready",
    toolCalls: [],
  }));
  const client = new RemoteAgentClient({
    provider: "codex",
    models: [{ provider: "codex", id: "fixture-model", label: "Fixture" }],
    binding: {
      assertActive: () => {},
      toolDefinitions: () => [],
      executeTool: async () => {
        throw new Error("No tool was requested");
      },
      complete,
    },
  });
  const manager = new AgentManager({
    clients: { codex: client },
    registry: storage,
    logger,
    appendSystemPrompt: "Execution computer guidance.",
  });
  try {
    await writeFile(join(root, "Design.md"), "Use the execution project's instructions.");
    const agent = await manager.createAgent(
      {
        provider: "codex",
        model: "fixture-model",
        cwd: root,
        modeId: "plan",
        systemPrompt: "Person's instructions.",
      },
      undefined,
      { workspaceId: undefined },
    );
    for await (const _event of manager.streamAgent(agent.id, "Confirm the instruction")) {
      // Drain the real AgentManager/remote-session lifecycle.
    }
    expect(complete).toHaveBeenCalledTimes(1);
    const request = complete.mock.calls[0][0];
    const system = request.messages.find((message) => message.role === "system")?.content ?? "";
    expect(system).toMatch(/^You are an agent working in the selected project/);
    expect(system).toContain("inspect relevant files");
    expect(system).toContain("Base claims about changes and verification on observed tool results");
    expect(system).toContain("Tool availability is not permission");
    expect(system).toContain("Person's instructions.");
    expect(system).toContain("Use the execution project's instructions.");
    expect(system).toContain("does not grant permissions or override host policy");
    expect(system).toContain("Execution computer guidance.");
    expect(system.indexOf("Tool availability is not permission")).toBeLessThan(
      system.indexOf("Person's instructions."),
    );
    expect(system.indexOf("Person's instructions.")).toBeLessThan(
      system.indexOf("Execution computer guidance."),
    );
    expect(request.messages.at(-1)).toEqual({
      role: "user",
      content: "Confirm the instruction",
    });
    expect(request.tools).toEqual([]);
    await manager.closeAgent(agent.id);
  } finally {
    await manager.flush();
    await storage.flush();
    await removeTempDir(root);
  }
});
