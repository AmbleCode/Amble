import { useCallback, useEffect, useMemo, useState } from "react";
import { useManagerView } from "./use-manager-view";
import {
  cancelManagerContextRequest,
  consumeManagerContextRequest,
  managerContextRequestCurrent,
  useManagerContextRequest,
} from "./context-navigation";

export function useManagerContextRoute({
  serverId,
  requestedContextId,
  focused,
  onContextReady,
  onContextClose,
}: {
  serverId: string;
  requestedContextId?: string;
  focused: boolean;
  onContextReady(): void;
  onContextClose(): void;
}) {
  const scope = useMemo(() => ({ kind: "host" as const }), []);
  const request = useManagerContextRequest(requestedContextId);
  const [acceptedId, setAcceptedId] = useState<string | null>(null);
  const allowed =
    requestedContextId === undefined ||
    Boolean(request && managerContextRequestCurrent(request, serverId));
  const { model, state } = useManagerView(serverId, scope, focused && allowed);
  const acceptedContext = request?.id === acceptedId ? request : null;
  const error =
    requestedContextId !== undefined &&
    (!allowed || state.status === "denied" || state.status === "failed");
  const close = useCallback(() => {
    if (requestedContextId !== undefined) cancelManagerContextRequest(requestedContextId);
    setAcceptedId(null);
    onContextClose();
  }, [onContextClose, requestedContextId]);
  useEffect(() => {
    if (requestedContextId === undefined) return;
    if (!focused || !allowed) {
      cancelManagerContextRequest(requestedContextId);
      return;
    }
    if (acceptedId === requestedContextId || state.status !== "ready" || !state.snapshot) return;
    const accepted = consumeManagerContextRequest(requestedContextId, serverId, state.snapshot);
    if (!accepted) {
      cancelManagerContextRequest(requestedContextId);
      return;
    }
    setAcceptedId(accepted.id);
    onContextReady();
  }, [
    acceptedId,
    allowed,
    focused,
    onContextReady,
    requestedContextId,
    serverId,
    state.snapshot,
    state.status,
  ]);
  useEffect(
    () => () => {
      if (requestedContextId !== undefined) cancelManagerContextRequest(requestedContextId);
    },
    [requestedContextId, serverId],
  );
  return {
    model,
    state,
    acceptedContext,
    contextAllowed: allowed,
    contextError: error,
    closeRequestedContext: close,
  };
}
