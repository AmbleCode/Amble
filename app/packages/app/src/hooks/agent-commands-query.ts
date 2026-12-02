// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { QueryClient } from "@tanstack/react-query";
import type { AgentProvider } from "@getpaseo/protocol/agent-types";
import { normalizeWorkspacePath } from "@/utils/workspace-identity";

export const AGENT_COMMANDS_QUERY_ROOT = "agentCommands";

export interface AgentCommandsDraftConfig {
  provider: AgentProvider;
  cwd: string;
  modeId?: string;
  model?: string;
  thinkingOptionId?: string;
  featureValues?: Record<string, unknown>;
}

export function normalizeAgentCommandsCwd(cwd: string): string {
  return normalizeWorkspacePath(cwd) ?? "";
}

export function agentCommandsQueryRoot(serverId: string) {
  return [AGENT_COMMANDS_QUERY_ROOT, serverId] as const;
}

export function sessionAgentCommandsQueryKey(input: { serverId: string; agentId: string }) {
  return [...agentCommandsQueryRoot(input.serverId), "session", input.agentId] as const;
}

function draftAgentCommandsCheckoutScope(input: { serverId: string; cwd: string }) {
  return [
    ...agentCommandsQueryRoot(input.serverId),
    "draft",
    "cwd",
    normalizeAgentCommandsCwd(input.cwd),
  ] as const;
}

export function draftAgentCommandsQueryKey(input: {
  serverId: string;
  draftConfig: AgentCommandsDraftConfig;
}) {
  const { draftConfig } = input;
  return [
    ...draftAgentCommandsCheckoutScope({ serverId: input.serverId, cwd: draftConfig.cwd }),
    "provider",
    draftConfig.provider,
    "mode",
    draftConfig.modeId ?? null,
    "model",
    draftConfig.model ?? null,
    "thinking",
    draftConfig.thinkingOptionId ?? null,
    "features",
    draftConfig.featureValues ?? null,
  ] as const;
}

// Draft commands include project skills read from the checkout. When the checkout moves to
// another branch the cached list describes files that are gone, so it is dropped rather than
// shown while a refetch runs.
export function resetDraftAgentCommandsForCheckout(
  queryClient: QueryClient,
  input: { serverId: string; cwd: string },
): Promise<void> {
  return queryClient.resetQueries({ queryKey: draftAgentCommandsCheckoutScope(input) });
}

export function agentCommandsQueryKey(input: {
  serverId: string;
  agentId: string;
  draftConfig?: AgentCommandsDraftConfig;
}) {
  if (input.draftConfig) {
    return draftAgentCommandsQueryKey({
      serverId: input.serverId,
      draftConfig: input.draftConfig,
    });
  }
  return sessionAgentCommandsQueryKey({ serverId: input.serverId, agentId: input.agentId });
}

// A provider toggle makes the host announce a new catalog for every scope it knows, in several
// transitions. Each announcement used to invalidate every open agent's command list, so one
// toggle cost agents x scopes x transitions remote requests. Commands only need to reflect the
// settled catalog, so announcements within this window share one invalidation. A request already
// in flight is still replaced, so a command list never settles on a pre-toggle catalog.
export const AGENT_COMMANDS_INVALIDATION_DELAY_MS = 750;

const pendingInvalidations = new WeakMap<QueryClient, Map<string, ReturnType<typeof setTimeout>>>();

export function scheduleAgentCommandsInvalidation(input: {
  queryClient: QueryClient;
  serverId: string;
  delayMs?: number;
}): void {
  let timers = pendingInvalidations.get(input.queryClient);
  if (!timers) {
    timers = new Map();
    pendingInvalidations.set(input.queryClient, timers);
  }
  if (timers.has(input.serverId)) return;
  const pending = timers;
  const timer = setTimeout(() => {
    pending.delete(input.serverId);
    void input.queryClient.invalidateQueries({
      queryKey: agentCommandsQueryRoot(input.serverId),
      exact: false,
    });
  }, input.delayMs ?? AGENT_COMMANDS_INVALIDATION_DELAY_MS);
  timers.set(input.serverId, timer);
}
