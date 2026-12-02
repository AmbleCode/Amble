import { useEffect, useState } from "react";
import type { GitToolsModel } from "./model";
import {
  openRemoteBranchDeletionForm,
  reviewedRemoteBranchOperation,
} from "./remote-branch-deletion-model";
import { useRemotePolicyRuntime } from "./remote-policy-runtime";

export function useRemoteBranchDeletionForm(
  serverId: string,
  workspaceId: string,
  model: GitToolsModel,
  enabled: boolean,
  cleanup = false,
  tag = false,
) {
  let feature: Parameters<typeof useRemotePolicyRuntime>[4] = "gitToolsRemoteBranchDeletion";
  if (cleanup) feature = "gitToolsRemoteBranchCleanup";
  else if (tag) feature = "gitToolsRemoteTagDeletion";
  const runtime = useRemotePolicyRuntime(serverId, workspaceId, model, enabled, feature);
  const [form] = useState(() => {
    const draftScope = runtime.context().draftScope;
    let initialDraft = model.readRemoteDeletionDraft(draftScope);
    if (cleanup) initialDraft = model.readRemoteCleanupDraft(draftScope);
    else if (tag) initialDraft = model.readRemoteTagDeletionDraft(draftScope);
    return openRemoteBranchDeletionForm({
      cleanup,
      tag,
      initialDraft,
      saveDraft: (draft) => {
        if (cleanup)
          model.saveRemoteCleanupDraft(draftScope, { ...draft, baseRef: draft.baseRef ?? "" });
        else if (tag) model.saveRemoteTagDeletionDraft(draftScope, draft);
        else model.saveRemoteDeletionDraft(draftScope, draft);
      },
      context: runtime.context,
      inspect: (remote, ref, baseRef) => {
        if (cleanup)
          return runtime.client().workspaceGitToolsRemoteBranchCleanupPreview(workspaceId, {
            remote,
            ref,
            baseRef: baseRef ?? "",
          });
        if (tag)
          return runtime
            .client()
            .workspaceGitToolsRemoteTagDeletionPreview(workspaceId, { remote, ref });
        return runtime
          .client()
          .workspaceGitToolsRemoteBranchDeletionPreview(workspaceId, { remote, ref });
      },
      remove: async (review) => {
        let failureCode: string | undefined;
        const completed = await runtime.execute(
          reviewedRemoteBranchOperation(review),
          review.guard,
          false,
          undefined,
          undefined,
          (failure) => {
            failureCode = failure.code;
          },
        );
        if (failureCode) throw new Error(failureCode);
        return completed;
      },
    });
  });
  useEffect(() => () => form.close(), [form]);
  return { form, connected: runtime.connected, active: runtime.active };
}
