import { expect, it, vi } from "vitest";
import type { AgentSessionConfig } from "@getpaseo/protocol/agent-types";
import {
  EventResponsibilityService,
  type ResponsibilityState,
} from "../../packages/server/src/features/events-and-schedules/event-responsibilities/index.js";
import { WorkspaceScriptRuntimeStore } from "../../packages/server/src/server/workspace-script-runtime-store.js";
import { startResponsibilityRepair } from "../../packages/app/src/features/events-and-schedules/event-responsibilities/intake";

it("real script runtime failure reaches retained intake only after explicit Start", async () => {
  const source = new WorkspaceScriptRuntimeStore();
  let saved: ResponsibilityState | null = null;
  const service = new EventResponsibilityService({
    actorId: "developer-a",
    scope: { projectId: "project-a", workspaceId: "workspace-a", scriptName: "tests" },
    source,
    registered: () => true,
    authorized: () => true,
    eligible: () => true,
    onAuthorityChanged: () => () => undefined,
    persistence: {
      load: () => saved,
      save: (state) => {
        saved = structuredClone(state);
      },
    },
  });
  const createAgent = vi.fn(async () => ({ id: "admitted-fixture-task" }));
  try {
    service.setEnabled(true);
    source.set({
      workspaceId: "workspace-a",
      scriptName: "tests",
      type: "script",
      terminalId: "local-terminal",
      lifecycle: "running",
      exitCode: null,
    });
    source.set({
      workspaceId: "workspace-a",
      scriptName: "tests",
      type: "script",
      terminalId: "local-terminal",
      lifecycle: "stopped",
      exitCode: 2,
      outputTail: "secret=should-not-project",
    });
    expect(createAgent).not.toHaveBeenCalled();
    const proposal = service.snapshot().proposals[0];
    expect(proposal.state).toBe("review");
    const result = await startResponsibilityRepair({
      proposalId: proposal.id,
      workspaceId: "workspace-a",
      config: {
        provider: "codex",
        cwd: "approved-project",
        model: "retained-model",
      } as AgentSessionConfig,
      client: {
        claimForIntake: async (id) => service.claimForIntake(id),
        setEnabled: async (enabled) => service.setEnabled(enabled),
      },
      intake: { createAgent },
    });
    expect(result.agentId).toBe("admitted-fixture-task");
    expect(createAgent).toHaveBeenCalledTimes(1);
    expect(createAgent.mock.calls[0]).not.toContain("secret=should-not-project");
    expect(JSON.stringify(createAgent.mock.calls)).not.toContain("secret=should-not-project");
    expect(service.snapshot().proposals[0].state).toBe("handed_off");
  } finally {
    service.dispose();
    source.dispose();
  }
});
