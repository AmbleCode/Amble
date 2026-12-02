import type { AgentLifecycleStatus } from "@getpaseo/protocol/agent-lifecycle";
import type { AgentAttentionReason } from "@getpaseo/protocol/agent-state-bucket";
import { deriveSidebarStateBucket, type SidebarStateBucket } from "@/utils/sidebar-agent-state";

export interface AgentTabStatusInput {
  status: AgentLifecycleStatus | null | undefined;
  /**
   * Whether the client thinks a turn is in flight. This is an optimistic signal: it stays true
   * while a submitted message is unacknowledged or a turn liveness frame is open, even after the
   * daemon has already finalised the run.
   */
  isTurnActive: boolean;
  requiresAttention: boolean | null | undefined;
  attentionReason?: AgentAttentionReason;
  pendingPermissionCount?: number;
}

/**
 * The status bucket an agent tab icon renders.
 *
 * The live turn is optimistic, so it must not override a finished/error attention the daemon has
 * already set: doing that paints the running ring on a finished agent while its sidebar row shows
 * the unread dot. When the agent is genuinely running again the daemon status itself is "running",
 * so trusting `status` still surfaces the ring without the optimistic override.
 */
export function resolveAgentTabStatusBucket(input: AgentTabStatusInput): SidebarStateBucket | null {
  if (!input.status) {
    return null;
  }
  const status = input.isTurnActive && !input.requiresAttention ? "running" : input.status;
  return deriveSidebarStateBucket({
    status,
    pendingPermissionCount: input.pendingPermissionCount ?? 0,
    requiresAttention: input.requiresAttention ?? undefined,
    attentionReason: input.attentionReason ?? null,
  });
}
