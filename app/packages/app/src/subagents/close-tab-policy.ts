// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { readBotAgentDescriptor } from "@getpaseo/protocol/bot-creation";
import type { Agent } from "@/stores/session-store";

export type CloseAgentTabPolicy = { kind: "archive-on-close" } | { kind: "layout-only" };

export function resolveCloseAgentTabPolicy(
  agent: (Pick<Agent, "parentAgentId"> & Partial<Pick<Agent, "labels">>) | null | undefined,
): CloseAgentTabPolicy {
  // Amble: a Bot is dropped once all its chats are archived, so closing its tab only dismisses it.
  if (agent?.parentAgentId || readBotAgentDescriptor(agent?.labels)) {
    return { kind: "layout-only" };
  }

  return { kind: "archive-on-close" };
}
