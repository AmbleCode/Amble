import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, test, vi } from "vitest";
import { AgentManager } from "../../../server/agent/agent-manager.js";
import { MockLoadTestAgentClient } from "../../../server/agent/providers/mock-load-test-agent.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { CloudRuntimeAdmission } from "./index.js";

function assertAgentFixtureCleanup(root: string) {
  if (
    path.dirname(root) !== path.resolve(os.tmpdir()) ||
    !path.basename(root).startsWith("amble-cloud-runtime-agent-")
  )
    throw new Error("cleanup denied");
}

test("existing agents and host-owned continuations cannot start new turns after deadline; history and cancellation remain", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-cloud-runtime-agent-"));
  let now = Date.parse("2026-10-22T12:00:00Z");
  const client = new MockLoadTestAgentClient();
  const create = vi.spyOn(client, "createSession");
  const manager = new AgentManager({ clients: { mock: client }, logger: createTestLogger() });
  try {
    const gate = new CloudRuntimeAdmission(() => now);
    gate.setRunDeadline(new Date(now + 1000).toISOString());
    manager.setCloudRuntimeAdmissionGuard(() => gate.assertNewWork());
    const agent = await manager.createAgent(
      {
        provider: "mock",
        cwd: root,
        featureValues: { mockPersistHistory: true, mockAssistantResponse: "done" },
      },
      undefined,
      { workspaceId: undefined },
    );
    const session = agent.session!;
    const start = vi.spyOn(session, "startTurn");
    now += 1000;
    await expect(manager.runAgent(agent.id, "new foreground turn")).rejects.toThrow(
      "DEADLINE_REACHED",
    );
    expect(() => manager.streamAgent(agent.id, "queued schedule or continuation")).toThrow(
      "DEADLINE_REACHED",
    );
    await expect(manager.replaceAgentRun(agent.id, "replace")).rejects.toThrow("DEADLINE_REACHED");
    expect(() => manager.tryRunOutOfBand(agent.id, "/mock handled-command")).toThrow(
      "DEADLINE_REACHED",
    );
    expect(start).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledTimes(1);
    expect(manager.getAgent(agent.id)?.id).toBe(agent.id);
    await manager.cancelAgentRun(agent.id);
    expect(manager.listAgents()).toHaveLength(1);
    await expect(
      manager.createAgent({ provider: "mock", cwd: root }, undefined, { workspaceId: undefined }),
    ).rejects.toThrow("DEADLINE_REACHED");
    expect(create).toHaveBeenCalledTimes(1);
  } finally {
    manager.prepareForShutdown();
    for (const agent of manager.listAgents({ includeInternal: true }))
      await manager.closeAgent(agent.id);
    await manager.flushForShutdown();
    assertAgentFixtureCleanup(root);
    await rm(root, { recursive: true, force: true });
  }
});

test("steering rechecks deadline after asynchronous host admission immediately before provider delivery", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-cloud-runtime-agent-"));
  let now = Date.parse("2026-10-22T12:00:00Z");
  const manager = new AgentManager({
    clients: { mock: new MockLoadTestAgentClient() },
    logger: createTestLogger(),
  });
  let stream: Promise<void> | undefined;
  try {
    const gate = new CloudRuntimeAdmission(() => now);
    gate.setRunDeadline(new Date(now + 1000).toISOString());
    manager.setCloudRuntimeAdmissionGuard(() => gate.assertNewWork());
    const agent = await manager.createAgent({ provider: "mock", cwd: root }, undefined, {
      workspaceId: undefined,
    });
    const steer = vi.spyOn(agent.session!, "steerActiveTurn");
    const events = manager.streamAgent(agent.id, "initial long task");
    stream = (async () => {
      for await (const _event of events) {
        /* existing provider owns execution */
      }
    })();
    await manager.waitForAgentRunStart(agent.id);
    let entered!: () => void;
    let release!: () => void;
    const admitted = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    const steering = manager.steerAgentRun(agent.id, "queued update", {
      assertAdmissionCurrent: async () => {
        entered();
        await pending;
      },
    });
    await admitted;
    now += 1000;
    release();
    await expect(steering).rejects.toThrow("DEADLINE_REACHED");
    expect(steer).not.toHaveBeenCalled();
    await manager.cancelAgentRun(agent.id);
    await stream;
  } finally {
    manager.prepareForShutdown();
    for (const agent of manager.listAgents({ includeInternal: true }))
      await manager.closeAgent(agent.id);
    await stream?.catch(() => undefined);
    await manager.flushForShutdown();
    assertAgentFixtureCleanup(root);
    await rm(root, { recursive: true, force: true });
  }
});
