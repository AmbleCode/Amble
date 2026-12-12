import { expect, it, vi } from "vitest";
import type { AgentSessionConfig } from "@getpaseo/protocol/agent-types";
import { startResponsibilityRepair } from "./intake";

const config = {
  provider: "codex",
  cwd: "approved-project",
  model: "chosen-model",
} as AgentSessionConfig;
it("explicit Start retains current model and normal intake admission without inference", async () => {
  const createAgent = vi.fn(async () => ({ id: "agent-a" }));
  const claimForIntake = vi.fn(async () => ({
    proposalId: "proposal-a",
    workspaceId: "workspace-a",
    prompt: "Real observed failure context",
  }));
  const result = await startResponsibilityRepair({
    config,
    workspaceId: "workspace-a",
    proposalId: "proposal-a",
    client: { claimForIntake, setEnabled: vi.fn() },
    intake: { createAgent },
  });
  expect(result.agentId).toBe("agent-a");
  expect(createAgent).toHaveBeenCalledWith(
    expect.objectContaining({
      config,
      workspaceId: "workspace-a",
      initialPrompt: "Real observed failure context",
      clientMessageId: "responsibility-proposal-a",
    }),
  );
});
it("a revoked claim and a delayed foreign-workspace response never create an agent", async () => {
  const createAgent = vi.fn();
  for (const claimForIntake of [
    vi.fn(async () => {
      throw new Error("denied");
    }),
    vi.fn(async () => ({
      proposalId: "proposal-a",
      workspaceId: "workspace-b",
      prompt: "foreign",
    })),
  ]) {
    await expect(
      startResponsibilityRepair({
        config,
        workspaceId: "workspace-a",
        proposalId: "proposal-a",
        client: { claimForIntake, setEnabled: vi.fn() },
        intake: { createAgent },
      }),
    ).rejects.toThrow();
  }
  expect(createAgent).not.toHaveBeenCalled();
});
it("normal host create denial is retained without retry or fabricated success", async () => {
  const createAgent = vi.fn(async () => {
    throw new Error("revoked at final admission");
  });
  await expect(
    startResponsibilityRepair({
      config,
      workspaceId: "workspace-a",
      proposalId: "proposal-a",
      client: {
        setEnabled: vi.fn(),
        claimForIntake: async () => ({
          proposalId: "proposal-a",
          workspaceId: "workspace-a",
          prompt: "context",
        }),
      },
      intake: { createAgent },
    }),
  ).rejects.toThrow("revoked");
  expect(createAgent).toHaveBeenCalledTimes(1);
});
