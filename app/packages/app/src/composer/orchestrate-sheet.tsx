import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { resolveOrchestrationTaskSeed } from "@/client-slash-commands";
import { OrchestrateSheet } from "@/features/cross-host/orchestrate";
import type { OrchestrateLocalRun } from "@/features/cross-host/orchestrate";

/**
 * The composer's explicit Orchestrate action. Opening the sheet never submits the
 * draft, and a run only starts when the person confirms it in the sheet.
 */
export function useComposerOrchestrateSheet({
  serverId,
  agentId,
  workspaceId,
  draftControls,
  enabled,
  disabled,
  attachmentCount,
  getText,
  submitOrchestration,
}: {
  serverId: string;
  agentId: string;
  workspaceId?: string | null;
  draftControls?: { selectedProvider: string | null; selectedModel: string };
  enabled: boolean;
  disabled: boolean;
  /**
   * How many attachments the composer holds. Orchestrate does not refuse them —
   * the sheet says whether the chosen mode carries them, so a run never silently
   * drops a screenshot the person attached.
   */
  attachmentCount: number;
  getText: () => string;
  /**
   * Sends one orchestrated run through the composer's send path. It takes the
   * run's helper-model choice so a per-run difference from the host's saved
   * defaults reaches the agent; `null` means the saved defaults apply.
   */
  submitOrchestration: (run: OrchestrateLocalRun) => void;
}) {
  const scopeKey = JSON.stringify([serverId, workspaceId, agentId]);
  const currentScope = useRef({ scopeKey, enabled, disabled });
  currentScope.current = { scopeKey, enabled, disabled };
  const [invocation, setInvocation] = useState<{ scopeKey: string; text: string } | null>(null);
  const invocationRef = useRef(invocation);
  invocationRef.current = invocation;
  const draftProvider = draftControls?.selectedProvider;
  const draftModelId = draftControls?.selectedModel;
  const draftModel = useMemo(
    () => (draftProvider && draftModelId ? { provider: draftProvider, model: draftModelId } : null),
    [draftProvider, draftModelId],
  );
  const allowOrchestrate = enabled && Boolean(serverId && workspaceId);

  useEffect(() => {
    setInvocation((current) => (current?.scopeKey === scopeKey && enabled ? current : null));
  }, [enabled, scopeKey]);

  const closeOrchestration = useCallback(
    () => setInvocation((current) => (current === invocation ? null : current)),
    [invocation],
  );
  const openOrchestration = useCallback((): boolean => {
    const current = currentScope.current;
    if (!allowOrchestrate || current.scopeKey !== scopeKey || !current.enabled || current.disabled)
      return false;
    // The sheet owns its own editable copy; the composer keeps its text, and the
    // command token that opened the sheet is not part of the task.
    setInvocation({ scopeKey, text: resolveOrchestrationTaskSeed(getText()) });
    return true;
  }, [allowOrchestrate, getText, scopeKey]);
  const handleStartLocalRun = useCallback(
    async (run: OrchestrateLocalRun) => {
      if (
        currentScope.current.scopeKey !== scopeKey ||
        !currentScope.current.enabled ||
        currentScope.current.disabled ||
        invocationRef.current !== invocation
      )
        return;
      closeOrchestration();
      submitOrchestration(run);
    },
    [closeOrchestration, invocation, scopeKey, submitOrchestration],
  );
  const orchestrationSheet = useMemo(
    () =>
      enabled && invocation?.scopeKey === scopeKey ? (
        <OrchestrateSheet
          key={scopeKey}
          primaryServerId={serverId}
          agentId={agentId}
          workspaceId={workspaceId ?? null}
          draftModel={draftModel}
          initialTask={invocation.text}
          attachmentCount={attachmentCount}
          onClose={closeOrchestration}
          onStartLocalRun={handleStartLocalRun}
        />
      ) : null,
    [
      agentId,
      attachmentCount,
      closeOrchestration,
      draftModel,
      enabled,
      handleStartLocalRun,
      invocation?.scopeKey,
      invocation?.text,
      scopeKey,
      serverId,
      workspaceId,
    ],
  );

  return { allowOrchestrate, openOrchestration, orchestrationSheet };
}
