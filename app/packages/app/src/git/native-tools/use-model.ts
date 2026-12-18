import { useHostMayHaveFeature } from "@/features/host-presence/update-notices";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { invalidateCheckoutGitQueriesForClient } from "@/git/query-keys";
import { useCheckoutStatusCacheOnly } from "@/git/use-status-query";
import { openGitToolsModel, type GitToolsPort } from "./model";
import { commitScopeKey, type CommitDraft } from "./commit-model";

export interface NativeGitScope {
  serverId: string;
  workspaceId: string;
  cwd: string;
  initialDraft?: CommitDraft;
  initialSelection?: { path: string | null; side: "working" | "staged" };
  reviewActive?: boolean;
  authorized?: boolean;
  onDraftChange: (draft: CommitDraft) => void;
  readDraft?: () => CommitDraft;
}

/** Call within a root keyed by host+workspace; input plumbing owns no Git authority. */
export function useNativeGitModel({
  serverId,
  workspaceId,
  cwd,
  initialDraft,
  initialSelection,
  reviewActive = true,
  authorized = true,
  onDraftChange,
  readDraft,
}: NativeGitScope) {
  const active = useRetainedPanelActive();
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  // A computer that has not answered is offline here, not out of date.
  const supported = useHostMayHaveFeature(serverId, "gitTools");
  const authorityKey = useSessionStore((state) =>
    JSON.stringify(state.sessions[serverId]?.serverInfo?.permissions?.slice().sort() ?? null),
  );
  const queryClient = useQueryClient();
  const lineSelectionSupported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.gitToolsLineSelection === true,
  );
  const discardSupported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.gitToolsDiscard === true,
  );
  const draftDelivery = useRef(onDraftChange);
  draftDelivery.current = onDraftChange;
  const [model] = useState(() =>
    openGitToolsModel(
      initialDraft,
      (draft) => draftDelivery.current(draft),
      initialSelection,
      readDraft,
      commitScopeKey(serverId, workspaceId),
    ),
  );
  const port = useMemo<GitToolsPort | null>(
    () =>
      client
        ? {
            snapshot: () => client.workspaceGitToolsSnapshot(workspaceId),
            diff: (path, side) => client.workspaceGitToolsDiff(workspaceId, { path, side }),
            execute: (operation, guard) =>
              client.workspaceGitToolsExecute(workspaceId, operation, guard),
            changed: () => {
              void invalidateCheckoutGitQueriesForClient(queryClient, { serverId, cwd });
              void queryClient.invalidateQueries({
                queryKey: ["branchSuggestions", serverId, workspaceId],
                exact: true,
              });
            },
          }
        : null,
    [client, workspaceId, queryClient, serverId, cwd],
  );
  useEffect(() => {
    model.configure({
      active,
      connected,
      supported,
      port,
      reviewActive,
      authorized,
      authorityKey,
      lineSelectionSupported,
      discardSupported,
    });
  }, [
    model,
    active,
    connected,
    supported,
    port,
    reviewActive,
    authorized,
    authorityKey,
    lineSelectionSupported,
    discardSupported,
  ]);
  useEffect(() => () => model.close(), [model]);
  // A branch switch, stash or restore made outside this view must not leave its old files listed.
  const status = useCheckoutStatusCacheOnly({ serverId, cwd }).data;
  const checkout = status?.isGit ? `${status.currentBranch ?? ""}:${status.isDirty}` : null;
  const seenCheckout = useRef(checkout);
  useEffect(() => {
    const previous = seenCheckout.current;
    seenCheckout.current = checkout;
    // The first status describes what the first snapshot already read.
    if (previous !== null && checkout !== null && previous !== checkout) void model.refresh();
  }, [model, checkout]);
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  return { model, state, active, connected, supported };
}
