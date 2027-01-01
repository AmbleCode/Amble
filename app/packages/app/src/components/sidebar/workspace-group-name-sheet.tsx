import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { AdaptiveRenameModal } from "@/components/rename-modal";
import {
  useWorkspaceGroups,
  WORKSPACE_GROUP_NAME_MAX_LENGTH,
} from "@/stores/workspace-groups-store";
import { useWorkspaceGroupNameRequest } from "@/stores/workspace-groups-store/name-request";

/** Names a new group or renames one. */
export function WorkspaceGroupNameSheet() {
  const { t } = useTranslation();
  const request = useWorkspaceGroupNameRequest((state) => state.request);
  const close = useWorkspaceGroupNameRequest((state) => state.close);
  const createGroup = useWorkspaceGroups((state) => state.createGroup);
  const renameGroup = useWorkspaceGroups((state) => state.renameGroup);
  const handleSubmit = useCallback(
    (name: string) => {
      if (request?.mode === "create") {
        createGroup(request.projectKey, name, request.workspaceKey);
      } else if (request?.mode === "rename") {
        renameGroup(request.projectKey, request.groupId, name);
      }
    },
    [createGroup, renameGroup, request],
  );
  if (!request) return null;
  return (
    <AdaptiveRenameModal
      visible
      title={t(request.mode === "create" ? "workspaceGroups.newGroup" : "workspaceGroups.rename")}
      initialValue={request.mode === "rename" ? request.name : ""}
      placeholder={t("workspaceGroups.namePlaceholder")}
      maxLength={WORKSPACE_GROUP_NAME_MAX_LENGTH}
      onClose={close}
      onSubmit={handleSubmit}
      testID="sidebar-workspace-group-name"
    />
  );
}
