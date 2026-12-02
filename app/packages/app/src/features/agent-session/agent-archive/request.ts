import type { ConfirmDialogInput } from "@/utils/confirm-dialog";

export interface AgentArchiveTarget {
  serverId: string;
  agentId: string;
}

interface AgentArchiveRequestDependencies {
  canArchive: (target: AgentArchiveTarget) => boolean;
  confirm: (input: ConfirmDialogInput) => Promise<boolean>;
  confirmation: ConfirmDialogInput;
  archive: (target: AgentArchiveTarget) => Promise<void>;
}

/** Confirmation precedes every mutation, including local navigation and draft replacement. */
export function createAgentArchiveRequest(deps: AgentArchiveRequestDependencies) {
  const pending = new Set<string>();
  return async (target: AgentArchiveTarget, beforeArchive?: () => void): Promise<boolean> => {
    const key = JSON.stringify([target.serverId, target.agentId]);
    if (pending.has(key) || !deps.canArchive(target)) return false;
    pending.add(key);
    try {
      if (!(await deps.confirm(deps.confirmation)) || !deps.canArchive(target)) return false;
      beforeArchive?.();
      await deps.archive(target);
      return true;
    } finally {
      pending.delete(key);
    }
  };
}
