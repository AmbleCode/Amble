import { useCallback, useEffect, useMemo } from "react";
import { useSessionStore } from "@/stores/session-store";
import { reviewBaseScopeKey, type ReviewBaseScope } from "./model";
import { useReviewBaseStore } from "./store";

export function useReviewBaseSelection(scope: ReviewBaseScope) {
  const { serverId, repositoryRoot, cwd, workspaceId } = scope;
  const scopeKey = useMemo(
    () => reviewBaseScopeKey({ serverId, repositoryRoot, cwd, workspaceId }),
    [serverId, repositoryRoot, cwd, workspaceId],
  );
  const selected = useReviewBaseStore((state) => state.selectedByScope[scopeKey] ?? null);
  const hydrated = useReviewBaseStore((state) => state.hydrated);
  const storageError = useReviewBaseStore((state) => state.storageError);
  const hydrate = useReviewBaseStore((state) => state.hydrate);
  const selectInStore = useReviewBaseStore((state) => state.select);
  const supported = useSessionStore(
    (state) =>
      state.sessions[scope.serverId]?.serverInfo?.features?.checkoutComparisonBase === true,
  );
  useEffect(() => {
    void hydrate();
  }, [hydrate]);
  const select = useCallback(
    (ref: string | null) => selectInStore(scopeKey, ref),
    [scopeKey, selectInStore],
  );
  return { scopeKey, selected, hydrated, storageError, supported, select };
}
