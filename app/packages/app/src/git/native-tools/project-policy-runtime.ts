import { useEffect, useState } from "react";
import type { GitToolsModel } from "./model";
import { openProjectPolicyForm } from "./project-policy-model";
import { useRemotePolicyRuntime } from "./remote-policy-runtime";
export function useProjectPolicyForm(
  serverId: string,
  workspaceId: string,
  model: GitToolsModel,
  enabled: boolean,
) {
  const runtime = useRemotePolicyRuntime(
    serverId,
    workspaceId,
    model,
    enabled,
    "gitToolsProjectGitPolicy",
  );
  const [form] = useState(() => {
    const draftScope = runtime.context().draftScope;
    return openProjectPolicyForm({
      initialDraft: model.readLocalPolicyDraft(draftScope),
      saveDraft: (draft) => model.saveLocalPolicyDraft(draftScope, draft),
      context: runtime.context,
      inspect: () => runtime.client().workspaceGitToolsProjectGitPolicy(workspaceId),
      save: (review) => runtime.execute(review.operation, review.guard),
    });
  });
  useEffect(() => () => form.close(), [form]);
  return { form, connected: runtime.connected, active: runtime.active };
}
