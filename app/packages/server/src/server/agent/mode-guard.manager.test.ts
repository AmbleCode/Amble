import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { ModeChangeActor } from "../../features/agent-session/agent-mode-guard/index.js";
import { createTestLogger } from "../../test-utils/test-logger.js";
import { createTestAgentClients } from "../test-utils/fake-agent-client.js";
import { AgentManager } from "./agent-manager.js";
import { createAgentMessageDelivery } from "./agent-messages/index.js";
import { sendPreparedPromptToAgent, sendPromptToAgent } from "./agent-prompt.js";
import { AgentStorage } from "./agent-storage.js";

const logger = createTestLogger();

describe("AgentManager permission choke point", () => {
  let workdir: string;
  let storage: AgentStorage;
  let manager: AgentManager;
  let callerId: string;
  let targetId: string;

  beforeEach(async () => {
    workdir = mkdtempSync(join(tmpdir(), "agent-mode-choke-test-"));
    storage = new AgentStorage(join(workdir, "agents"), logger);
    manager = new AgentManager({ clients: createTestAgentClients(), registry: storage, logger });
    const create = (modeId: string) =>
      manager.createAgent({ provider: "codex", cwd: workdir, modeId }, undefined, {
        workspaceId: undefined,
      });
    callerId = (await create("default")).id;
    targetId = (await create("default")).id;
  });

  afterEach(async () => {
    manager.prepareForShutdown();
    await Promise.all(manager.listAgents().map((agent) => manager.closeAgent(agent.id)));
    await manager.flushForShutdown();
    await storage.flush();
    rmSync(workdir, { recursive: true, force: true });
  });

  const asCaller = (): ModeChangeActor => ({ kind: "agent", callerAgentId: callerId });

  it("refuses an agent raising another agent or itself", async () => {
    await expect(manager.setAgentMode(targetId, "bypassPermissions", asCaller())).rejects.toThrow(
      "AGENT_MODE_ESCALATION_DENIED",
    );
    await expect(manager.setAgentMode(callerId, "full-access", asCaller())).rejects.toThrow(
      "AGENT_MODE_ESCALATION_DENIED",
    );
    expect(manager.getAgent(targetId)?.currentModeId).toBe("default");
    expect(manager.getAgent(callerId)?.currentModeId).toBe("default");
  });

  it("fails closed when the actor is missing or unknown", async () => {
    await expect(
      manager.setAgentMode(targetId, "bypassPermissions", undefined as never),
    ).rejects.toThrow("AGENT_MODE_ESCALATION_DENIED");
    await expect(
      manager.setAgentMode(targetId, "bypassPermissions", { kind: "other" } as never),
    ).rejects.toThrow("AGENT_MODE_ESCALATION_DENIED");
    await expect(
      manager.setAgentMode(targetId, "bypassPermissions", {
        kind: "agent",
        callerAgentId: "ghost",
      }),
    ).rejects.toThrow("AGENT_MODE_ESCALATION_DENIED");
  });

  it("allows owner-side and internal actors", async () => {
    await manager.setAgentMode(targetId, "full-access", { kind: "owner-connection" });
    expect(manager.getAgent(targetId)?.currentModeId).toBe("full-access");
    await manager.setAgentMode(targetId, "default", { kind: "internal" });
    expect(manager.getAgent(targetId)?.currentModeId).toBe("default");
  });

  it("lets an agent lower another agent's mode", async () => {
    await manager.setAgentMode(targetId, "full-access", { kind: "internal" });
    await manager.setAgentMode(targetId, "default", asCaller());
    expect(manager.getAgent(targetId)?.currentModeId).toBe("default");
  });

  it("refuses an agent enabling auto-accept on itself or another agent", async () => {
    await expect(
      manager.setAgentOptions(targetId, { ["auto_accept"]: true }, asCaller()),
    ).rejects.toThrow("AGENT_MODE_ESCALATION_DENIED");
    await expect(
      manager.setAgentOptions(callerId, { ["auto_accept"]: true }, asCaller()),
    ).rejects.toThrow("AGENT_MODE_ESCALATION_DENIED");
  });

  it.each([
    ["allow_all", true],
    ["approval_policy", "never"],
  ])("refuses %s through the real feature choke point (F14b)", async (id, value) => {
    await expect(
      manager.setAgentOptions(targetId, { [id as string]: value }, asCaller()),
    ).rejects.toThrow("AGENT_MODE_ESCALATION_DENIED");
    await expect(
      manager.setAgentOptions(callerId, { [id as string]: value }, asCaller()),
    ).rejects.toThrow("AGENT_MODE_ESCALATION_DENIED");
  });

  it("refuses a sessionMode on a prompt unless the actor may grant it", async () => {
    // The same dispatch the websocket server wires into the delivery queue.
    const agentMessages = createAgentMessageDelivery({
      dispatch: async (batch) =>
        (
          await sendPreparedPromptToAgent({
            agentManager: manager,
            agentStorage: storage,
            agentId: batch.recipientId,
            prompt: batch.prompt,
            sessionMode: batch.sessionMode,
            modeActor: batch.modeActor,
            logger,
          })
        ).disposition,
      onError: () => {},
    });
    const send = (modeActor: ModeChangeActor | undefined) =>
      sendPromptToAgent({
        agentMessages,
        agentManager: manager,
        agentStorage: storage,
        agentId: targetId,
        prompt: "hello",
        sessionMode: "bypassPermissions",
        ...(modeActor ? { modeActor } : {}),
        logger,
      });
    await expect(send(asCaller())).rejects.toThrow("AGENT_MODE_ESCALATION_DENIED");
    await expect(send(undefined)).rejects.toThrow("AGENT_MODE_ESCALATION_DENIED");
    expect(manager.getAgent(targetId)?.currentModeId).toBe("default");
  });
});
