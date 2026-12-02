import { useEffect, useState } from "react";
import { useSessionStore } from "@/stores/session-store";
import type { GitToolsModel } from "./model";
import { openRemoteProtectionForm } from "./remote-protection-model";
import { remotePolicyScope, useRemotePolicyRuntime } from "./remote-policy-runtime";

export function remoteProtectionScope(
  serverId: string,
  workspaceId: string,
  store = useSessionStore.getState(),
) {
  return remotePolicyScope(serverId, workspaceId, "gitToolsRemoteProtection", store);
}
export function useRemoteProtectionForm(
  serverId: string,
  workspaceId: string,
  model: GitToolsModel,
  enabled: boolean,
  tag = false,
) {
  const runtime = useRemotePolicyRuntime(
    serverId,
    workspaceId,
    model,
    enabled,
    tag ? "gitToolsRemoteTagProtection" : "gitToolsRemoteProtection",
  );
  const [form] = useState(() => {
    const draftScope = runtime.context().draftScope;
    return openRemoteProtectionForm({
      tag,
      initialDraft: tag ? model.readRemoteTagPolicyDraft(draftScope) : undefined,
      saveDraft: tag ? (draft) => model.saveRemoteTagPolicyDraft(draftScope, draft) : undefined,
      context: runtime.context,
      inspect: (remote, ref) =>
        tag
          ? runtime
              .client()
              .workspaceGitToolsRemoteTagProtectionPreview(workspaceId, { remote, ref })
          : runtime.client().workspaceGitToolsRemoteProtectionPreview(workspaceId, { remote, ref }),
      save: (review) =>
        runtime.execute(
          {
            kind: tag ? "remoteTagProtectionSet" : "remoteProtectionSet",
            projectId: review.page.projectId,
            remote: review.page.remote,
            ref: review.page.ref,
            destinationIdentity: review.page.destinationIdentity,
            remoteOid: review.page.remoteOid,
            reviewToken: review.page.reviewToken,
            expectedRevision: review.page.revision,
            status: review.status,
            confirm: true,
          },
          review.guard,
        ),
    });
  });
  useEffect(() => () => form.close(), [form]);
  return { form, connected: runtime.connected, active: runtime.active };
}
