// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { readBotAgentDescriptor } from "@getpaseo/protocol/bot-creation";
import type { Agent } from "@/stores/session-store";
import { isWorkspaceRootAgent } from "./workspace-root-policy";

export type CloseAgentTabPolicy = { kind: "archive-on-close" } | { kind: "layout-only" };

export function resolveCloseAgentTabPolicy(
  agent:
    | (Parameters<typeof isWorkspaceRootAgent>[0] & Partial<Pick<Agent, "archivedAt">>)
    | null
    | undefined,
  parentAgent?: Pick<Agent, "workspaceId" | "archivedAt">,
): CloseAgentTabPolicy {
  if (!agent) {
    return { kind: "archive-on-close" };
  }
  // Amble: a Bot is dropped once all its chats are archived, so closing its tab only dismisses it.
  if (readBotAgentDescriptor(agent.labels) || agent.archivedAt != null) {
    return { kind: "layout-only" };
  }
  if (isWorkspaceRootAgent(agent, parentAgent)) {
    return { kind: "archive-on-close" };
  }
  if (!parentAgent || parentAgent.archivedAt != null) {
    return { kind: "archive-on-close" };
  }
  return { kind: "layout-only" };
}
