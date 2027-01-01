import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { MenuItem, type MenuPageDefinition } from "@/components/ui/menu";
import { useSidebarViewStore } from "@/stores/sidebar-view-store";
import { useWorkspaceGroups, type WorkspaceGroup } from "@/stores/workspace-groups-store";
import { useWorkspaceGroupNameRequest } from "@/stores/workspace-groups-store/name-request";

export const WORKSPACE_GROUP_MENU_PAGE_ID = "workspaceGroup";

const EMPTY_GROUPS: readonly WorkspaceGroup[] = [];
const EMPTY_PAGES: MenuPageDefinition[] = [];

export interface WorkspaceGroupTarget {
  projectViewKey: string;
  workspaceKey: string;
}

function GroupOption({
  target,
  groupId,
  label,
  selected,
}: {
  target: WorkspaceGroupTarget;
  groupId: string | null;
  label: string;
  selected: boolean;
}) {
  const moveToGroup = useWorkspaceGroups((state) => state.moveToGroup);
  const handleSelect = useCallback(() => {
    moveToGroup(target.projectViewKey, target.workspaceKey, groupId);
  }, [groupId, moveToGroup, target]);
  return (
    <MenuItem
      selected={selected}
      onSelect={handleSelect}
      testID={`sidebar-workspace-group-option-${target.workspaceKey}-${groupId ?? "none"}`}
    >
      {label}
    </MenuItem>
  );
}

function NewGroupOption({ target }: { target: WorkspaceGroupTarget }) {
  const { t } = useTranslation();
  const openNameRequest = useWorkspaceGroupNameRequest((state) => state.open);
  const handleSelect = useCallback(() => {
    openNameRequest({
      mode: "create",
      projectKey: target.projectViewKey,
      workspaceKey: target.workspaceKey,
    });
  }, [openNameRequest, target]);
  return (
    <MenuItem onSelect={handleSelect} testID={`sidebar-workspace-group-new-${target.workspaceKey}`}>
      {t("workspaceGroups.newGroup")}
    </MenuItem>
  );
}

/**
 * The `Move to group` page of a workspace's menu. Groups only show when the list is by project,
 * so there is no page in the other views or for a workspace outside any project.
 */
export function useWorkspaceGroupMenuPages(
  projectViewKey: string | null,
  workspaceKey: string,
): MenuPageDefinition[] {
  const { t } = useTranslation();
  const byProject = useSidebarViewStore((state) => state.groupMode === "project");
  const groups = useWorkspaceGroups((state) =>
    projectViewKey ? (state.projects[projectViewKey] ?? EMPTY_GROUPS) : EMPTY_GROUPS,
  );
  return useMemo(() => {
    if (!byProject || !projectViewKey) return EMPTY_PAGES;
    const target = { projectViewKey, workspaceKey };
    const current = groups.find((group) => group.keys.includes(workspaceKey));
    return [
      {
        id: WORKSPACE_GROUP_MENU_PAGE_ID,
        title: t("workspaceGroups.moveToGroup"),
        content: (
          <>
            {groups.map((group) => (
              <GroupOption
                key={group.id}
                target={target}
                groupId={group.id}
                label={group.name}
                selected={group.id === current?.id}
              />
            ))}
            {current ? (
              <GroupOption
                target={target}
                groupId={null}
                label={t("workspaceGroups.none")}
                selected={false}
              />
            ) : null}
            <NewGroupOption target={target} />
          </>
        ),
      },
    ];
  }, [byProject, groups, projectViewKey, t, workspaceKey]);
}
