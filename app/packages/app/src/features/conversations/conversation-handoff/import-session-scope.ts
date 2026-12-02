import { useCallback, useEffect, useRef } from "react";
import type { AgentProvider } from "@getpaseo/protocol/agent-types";
import type { AgentIntakeClient } from "@/features/agent-session/agent-intake";

/** The open import sheet's host, project and visibility, folded into one key. */
export function conversationHandoffScopeKey(
  serverId: string | null,
  cwd?: string | null,
  workspaceId?: string | null,
) {
  return JSON.stringify([serverId, cwd ?? null, workspaceId ?? null]);
}

/**
 * Bind asynchronous imports to one open sheet on one computer/project, so a late
 * response cannot update a sheet the person reopened elsewhere.
 */
export function useImportScope(props: {
  visible: boolean;
  serverId: string | null;
  cwd?: string | null;
  workspaceId?: string | null;
  client: unknown;
}) {
  const identity = conversationHandoffScopeKey(props.serverId, props.cwd, props.workspaceId);
  const scope = useRef({
    identity,
    client: props.client,
    visible: props.visible,
    generation: 0,
    mounted: true,
  });
  if (
    scope.current.identity !== identity ||
    scope.current.client !== props.client ||
    scope.current.visible !== props.visible
  ) {
    scope.current = {
      identity,
      client: props.client,
      visible: props.visible,
      generation: scope.current.generation + 1,
      mounted: true,
    };
  }
  useEffect(() => {
    scope.current.mounted = true;
    return () => {
      scope.current.mounted = false;
    };
  }, []);
  const isCurrent = useCallback(
    (generation: number) =>
      scope.current.mounted && scope.current.visible && scope.current.generation === generation,
    [],
  );
  return { generation: scope.current.generation, isCurrent };
}

export function conversationCatalogStatus(
  requiresHostUpgrade: boolean,
  waitingForEntries: boolean,
) {
  if (requiresHostUpgrade) return "unsupported";
  return waitingForEntries ? "loading" : "ready";
}

/** Intake needs a checkout to anchor references to and an enabled provider to create with. */
export function canOfferIntake(input: {
  intakeClient: AgentIntakeClient | null | undefined;
  cwd: string | null | undefined;
  providers: readonly AgentProvider[] | null;
}): boolean {
  return Boolean(input.intakeClient && input.cwd && input.providers && input.providers.length > 0);
}
