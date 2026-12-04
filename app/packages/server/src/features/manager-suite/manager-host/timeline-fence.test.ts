import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { AgentManager } from "../../../server/agent/agent-manager.js";
import { AgentStorage } from "../../../server/agent/agent-storage.js";
import { createTestAgentClients } from "../../../server/test-utils/fake-agent-client.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";

/**
 * Amble's queued-read model is what the manager-suite fences rely on: a write called before the
 * fence settles in the same per-agent queue, and the head read afterwards includes it. These two
 * cases are the fence's two answers — a stale captured head must stop matching, an unchanged head
 * must keep matching.
 *
 * The row is written without being awaited, so the fence only sees it through the queue. A fence
 * that read a cached or separately-maintained head would answer `pass` here; the first case rules
 * that out. `awaitTimelineSettled` is kept in the fence because Amble's rule is settle-then-read,
 * but `describe` is queued too, so it is the read that carries this test.
 */
async function withManager<T>(run: (manager: AgentManager, cwd: string) => Promise<T>): Promise<T> {
  const directory = await mkdtemp(join(tmpdir(), "amble-manager-fence-"));
  const logger = createTestLogger();
  const manager = new AgentManager({
    clients: createTestAgentClients(),
    registry: new AgentStorage(join(directory, "agents"), logger),
    logger,
  });
  try {
    return await run(manager, directory);
  } finally {
    await Promise.all(manager.listAgents().map((agent) => manager.closeAgent(agent.id)));
    await rm(directory, { recursive: true, force: true });
  }
}

test("a fence rejects when a timeline write was called before it", async () => {
  await withManager(async (manager, cwd) => {
    const agent = await manager.createAgent({ provider: "codex", cwd }, undefined, {
      workspaceId: undefined,
    });
    const captured = await manager.getTimelineHead(agent.id);

    // Called, not awaited: the fence is what has to observe it.
    void manager.appendTimelineItem(agent.id, {
      type: "assistant_message",
      text: "written before the fence",
    });
    await manager.awaitTimelineSettled(agent.id);
    const head = await manager.getTimelineHead(agent.id);

    expect(head?.epoch).toBe(captured?.epoch);
    expect(head?.seq).not.toBe(captured?.seq);
  });
});

test("a fence passes when no timeline write happened before it", async () => {
  await withManager(async (manager, cwd) => {
    const agent = await manager.createAgent({ provider: "codex", cwd }, undefined, {
      workspaceId: undefined,
    });
    const captured = await manager.getTimelineHead(agent.id);

    await manager.awaitTimelineSettled(agent.id);
    const head = await manager.getTimelineHead(agent.id);

    expect(head?.epoch).toBe(captured?.epoch);
    expect(head?.seq).toBe(captured?.seq);
  });
});
