import { readBotAgentDescriptor } from "@getpaseo/protocol/bot-creation";
import type { Agent } from "@/stores/session-store";
import { topLevelAgentActivityBucket } from "@/utils/top-level-agent-activity";
import { workspaceAgentStatus } from "@/utils/workspace-agent-activity";
import type { WorkspaceTab } from "./model";

interface FinishedAgentTabsInput<T> {
  tabs: readonly T[];
  agents: ReadonlyMap<string, Agent>;
  workspaceId: string;
  hasQueuedMessages: (agentId: string) => boolean;
}

/** Only known, reviewed, inactive managed agents in this workspace qualify for archiving. */
export function selectFinishedAgentTabs<T extends Pick<WorkspaceTab, "tabId" | "target">>(
  input: FinishedAgentTabsInput<T>,
): T[] {
  return input.tabs.filter((tab) => {
    if (tab.target.kind !== "agent") return false;
    const agent = input.agents.get(tab.target.agentId);
    if (!agent || agent.archivedAt || agent.workspaceId !== input.workspaceId) return false;
    // A Bot is dropped once all its chats are archived, so bulk archiving leaves Bot chats alone.
    if (readBotAgentDescriptor(agent.labels)) return false;
    const status = workspaceAgentStatus(agent);
    if (status !== "idle" && status !== "closed") return false;
    if (input.hasQueuedMessages(agent.id)) return false;
    return topLevelAgentActivityBucket(agent, input.agents) === "done";
  });
}

/** Keep the original selection, but recheck each agent after confirmation and between closes. */
export async function closeFinishedAgentTabs(input: {
  readFinishedTabs: () => WorkspaceTab[];
  confirm: (count: number) => Promise<boolean>;
  /** Asked just before each close: a chat with a message still waiting stays open. */
  hasPendingMessages?: (agentId: string) => Promise<boolean>;
  closeAgentTab: (
    tab: WorkspaceTab & { target: { kind: "agent"; agentId: string } },
  ) => Promise<void>;
}): Promise<void> {
  const candidates = input.readFinishedTabs();
  if (candidates.length === 0 || !(await input.confirm(candidates.length))) return;
  for (const candidate of candidates) {
    const current = input.readFinishedTabs().find((tab) => tab.tabId === candidate.tabId);
    if (current?.target.kind !== "agent") continue;
    if (await input.hasPendingMessages?.(current.target.agentId)) continue;
    await input.closeAgentTab({ ...current, target: current.target });
  }
}
