import { useCallback, useMemo, useRef, useState } from "react";
import type { GitToolsSubmodulesDetails } from "@getpaseo/protocol/git-tools";
import { useSessionStore } from "@/stores/session-store";
import type { GitToolsModel, GitToolsState } from "./model";
import type { GitConfirmation } from "./operation-sheet";
import { useGitToolsOperations } from "./operations";
import type { useGitReadRuntime } from "./use-read-runtime";
import { useGitToolsCopy } from "./use-copy";
import {
  gitSubmoduleCheckoutOperation,
  gitSubmoduleSelectionProblem,
  selectGitSubmodule,
  type GitSubmoduleSelection,
  type GitSubmoduleTarget,
} from "./submodule-selection";
import {
  submoduleCheckoutTitle,
  submoduleInspectAgain,
  submoduleProblemMessage,
} from "./submodule-labels";

type SubmoduleRuntime = ReturnType<typeof useGitReadRuntime<GitToolsSubmodulesDetails>>;
interface SubmoduleReview {
  owner: SubmoduleRuntime["model"];
  page: GitToolsSubmodulesDetails;
  selection: GitSubmoduleSelection;
  operation: GitConfirmation["operation"];
}
export function useSubmoduleActions({
  serverId,
  workspaceId,
  runtime,
  model,
  state,
  enabled,
}: {
  serverId: string;
  workspaceId: string;
  runtime: SubmoduleRuntime;
  model: GitToolsModel;
  state: GitToolsState;
  enabled: boolean;
}) {
  const copy = useGitToolsCopy();
  const sourceKey = JSON.stringify([serverId, workspaceId]);
  const supported = useSessionStore(
    (store) => store.sessions[serverId]?.serverInfo?.features?.gitToolsSubmoduleCheckout === true,
  );
  const [review, setReview] = useState<SubmoduleReview | null>(null);
  const attemptedPage = useRef<GitToolsSubmodulesDetails | null>(null);
  const sourceOwner = useRef(runtime.model);
  sourceOwner.current = runtime.model;
  const check = useCallback(
    (value: SubmoduleReview) => {
      const current = runtime.model.getState();
      if (value.owner !== runtime.model || current.load !== "loaded" || current.page !== value.page)
        return submoduleProblemMessage("stale-selection");
      if (attemptedPage.current === value.page) return submoduleInspectAgain;
      if (
        useSessionStore.getState().sessions[serverId]?.serverInfo?.features
          ?.gitToolsSubmoduleCheckout !== true
      )
        return "This computer does not support local submodule checkout.";
      return submoduleProblemMessage(
        gitSubmoduleSelectionProblem(sourceKey, current.page, value.selection),
      );
    },
    [runtime.model, serverId, sourceKey],
  );
  const execute = useCallback<GitToolsModel["execute"]>(
    async (operation, guard, quiet, receiveReplay, receiveStashRecovery) => {
      if (!review || !enabled || !runtime.active || operation !== review.operation || check(review))
        return false;
      attemptedPage.current = review.page;
      const completed = await model.execute(
        operation,
        guard,
        quiet,
        receiveReplay,
        receiveStashRecovery,
        (failure) => {
          if (
            failure.submoduleMetadataDenied &&
            sourceOwner.current === review.owner &&
            review.owner.denyPage(review.page, failure.message)
          )
            setReview((current) => (current === review ? null : current));
        },
      );
      if (completed) void review.owner.refresh();
      return completed;
    },
    [review, enabled, runtime.active, check, model],
  );
  const executionOwner = useMemo(() => Object.assign({}, model, { execute }), [model, execute]);
  const operations = useGitToolsOperations({
    model: executionOwner,
    state,
    active: runtime.active,
    enabled: enabled && supported,
    scopeLabel: review?.selection.row.path ?? "",
  });
  const confirm = operations.confirm;
  const open = useCallback(
    (moduleId: string, target: GitSubmoduleTarget) => {
      const page = runtime.model.getState().page;
      const snapshot = model.getState().snapshot;
      if (!page || !snapshot || !enabled || !supported || !runtime.active) return;
      const selection = selectGitSubmodule(sourceKey, page, moduleId, target);
      if (!selection) return;
      const value: SubmoduleReview = {
        owner: runtime.model,
        page,
        selection,
        operation: gitSubmoduleCheckoutOperation(selection),
      };
      setReview(value);
      confirm({
        operation: value.operation,
        snapshot,
        title: copy(submoduleCheckoutTitle(target)),
        message: copy(
          "Check out {{path}} at {{oid}}. This changes the submodule's working files and detaches its HEAD. The parent repository's HEAD and index are preserved. Only local objects are used.",
          { path: selection.row.path, oid: selection.targetOid },
        ),
        eligibility: {
          expiresAtMs: 0,
          check: () => check(value),
          subscribe: (listener) => {
            const stopRead = value.owner.subscribe(listener);
            const stopSession = useSessionStore.subscribe(listener);
            return () => {
              stopRead();
              stopSession();
            };
          },
        },
      });
    },
    [runtime.model, runtime.active, model, enabled, supported, sourceKey, confirm, copy, check],
  );
  return {
    supported,
    open,
    overlays: review?.owner === runtime.model ? operations.overlays : null,
  };
}
