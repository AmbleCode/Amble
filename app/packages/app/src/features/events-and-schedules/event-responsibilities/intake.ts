import type { AgentSessionConfig } from "@getpaseo/protocol/agent-types";
import {
  createAgentTaskFromIntake,
  type AgentIntakeCreateClient,
} from "@/features/agent-session/agent-intake";

export interface ResponsibilityClient {
  setEnabled(enabled: boolean): Promise<void>;
  claimForIntake(id: string): Promise<{ proposalId: string; prompt: string; workspaceId: string }>;
}

/** Explicit user action; uses the current provider/model draft and normal host admission. */
export async function startResponsibilityRepair(options: {
  client: ResponsibilityClient;
  intake: AgentIntakeCreateClient;
  proposalId: string;
  workspaceId: string;
  config: AgentSessionConfig;
}) {
  const claim = await options.client.claimForIntake(options.proposalId);
  if (claim.workspaceId !== options.workspaceId || claim.proposalId !== options.proposalId)
    throw new Error("event_responsibility_scope_changed");
  return createAgentTaskFromIntake(options.intake, {
    config: options.config,
    workspaceId: claim.workspaceId,
    clientMessageId: `responsibility-${claim.proposalId}`,
    resolution: {
      status: "resolved",
      reference: null,
      summary: null,
      source: { kind: "message", text: claim.prompt, label: "Workspace script failure" },
      seed: { title: "Review script failure", prompt: claim.prompt, reference: null },
    },
  });
}
