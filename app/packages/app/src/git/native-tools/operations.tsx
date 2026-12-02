import { lazy, Suspense, useCallback, useState } from "react";
import type { GitToolsModel, GitToolsState } from "./model";
import type { OpenOperation } from "./management";
import type { GitConfirmation, GitOperationRequest } from "./operation-sheet";
const GitOperationSheet = lazy(() =>
  import("./operation-sheet").then((module) => ({ default: module.GitOperationSheet })),
);
const GitConfirmationSheet = lazy(() =>
  import("./operation-sheet").then((module) => ({ default: module.GitConfirmationSheet })),
);
export function useGitToolsOperations({
  model,
  state,
  active,
  enabled,
  scopeLabel,
}: {
  model: GitToolsModel;
  state: GitToolsState;
  active: boolean;
  enabled: boolean;
  scopeLabel: string;
}) {
  const [request, setRequest] = useState<GitOperationRequest | null>(null);
  const [confirmation, setConfirmation] = useState<GitConfirmation | null>(null);
  const open = useCallback<OpenOperation>(
    (kind, seed) => {
      const snapshot = model.getState().snapshot;
      if (!snapshot || !enabled) return;
      if (
        ["fetch", "remoteAdd", "remoteSet", "remoteRemove"].includes(kind) &&
        snapshot.canManageNetwork !== true
      )
        return;
      setRequest({
        kind,
        seed,
        snapshot: { head: snapshot.head, stateToken: snapshot.stateToken },
        changedCount: snapshot.files.length,
        parentCount: snapshot.history.find((commit) => commit.oid === seed?.ref)?.parents?.length,
      });
    },
    [model, enabled],
  );
  const confirm = useCallback(
    (value: GitConfirmation) => {
      if (enabled)
        setConfirmation({
          ...value,
          snapshot: { head: value.snapshot.head, stateToken: value.snapshot.stateToken },
        });
    },
    [enabled],
  );
  const close = useCallback(() => setRequest(null), []);
  const closeConfirmation = useCallback(
    () => setConfirmation((current) => (current === confirmation ? null : current)),
    [confirmation],
  );
  const overlays = (
    <Suspense fallback={null}>
      {request ? (
        <GitOperationSheet
          key={`${request.kind}:${request.snapshot.stateToken}`}
          request={request}
          visible={active && state.load !== "denied"}
          pending={state.pending}
          enabled={enabled}
          notice={state.notice}
          scopeLabel={scopeLabel}
          onClose={close}
          execute={model.execute}
        />
      ) : null}
      {confirmation ? (
        <GitConfirmationSheet
          key={`${confirmation.operation.kind}:${confirmation.snapshot.stateToken}`}
          confirmation={confirmation}
          visible={active && state.load !== "denied"}
          pending={state.pending}
          enabled={enabled}
          scopeLabel={scopeLabel}
          notice={state.notice}
          onClose={closeConfirmation}
          execute={model.execute}
        />
      ) : null}
    </Suspense>
  );
  return { open, confirm, overlays };
}
