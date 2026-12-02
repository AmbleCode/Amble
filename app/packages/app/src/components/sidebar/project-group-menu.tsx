import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { MenuItem, type MenuPageDefinition } from "@/components/ui/menu";
import {
  findGroupForMember,
  resolveProjectGroupName,
  useProjectGroups,
  useProjectGroupsReady,
  type ProjectGroup,
} from "@/stores/project-groups-store";

export const PROJECT_GROUP_MENU_PAGE_ID = "projectGroup";

const EMPTY_GROUPS: readonly ProjectGroup[] = [];

export interface ProjectGroupMenuModel {
  /** The group the project belongs to, or null when it stands alone. */
  group: ProjectGroup | null;
  /** The `Move to group` page: every group, then starting a new one. */
  pages: MenuPageDefinition[];
}

function ProjectGroupOption({
  projectViewKey,
  group,
  selected,
}: {
  projectViewKey: string;
  group: ProjectGroup;
  selected: boolean;
}) {
  const addToGroup = useProjectGroups((state) => state.addToGroup);
  const handleSelect = useCallback(() => {
    addToGroup(group.id, projectViewKey);
  }, [addToGroup, group.id, projectViewKey]);
  return (
    <MenuItem
      selected={selected}
      onSelect={handleSelect}
      testID={`sidebar-project-move-to-group-option-${projectViewKey}-${group.id}`}
    >
      {resolveProjectGroupName(group)}
    </MenuItem>
  );
}

function NewProjectGroupOption({ projectViewKey }: { projectViewKey: string }) {
  const { t } = useTranslation();
  const createGroupForProject = useProjectGroups((state) => state.createGroupForProject);
  const handleSelect = useCallback(() => {
    createGroupForProject(projectViewKey);
  }, [createGroupForProject, projectViewKey]);
  return (
    <MenuItem onSelect={handleSelect} testID={`sidebar-project-new-group-${projectViewKey}`}>
      {t("sidebar.projectGroups.newGroup")}
    </MenuItem>
  );
}

/**
 * Group actions for one project's menu. The page is data on the menu surface, so
 * both the kebab and the context menu open the same list.
 */
export function useProjectGroupMenuModel(projectViewKey: string): ProjectGroupMenuModel {
  const { t } = useTranslation();
  const groups = useProjectGroups((state) => state.groups);
  const groupsReady = useProjectGroupsReady();
  const visibleGroups = groupsReady ? groups : EMPTY_GROUPS;
  const group = findGroupForMember(visibleGroups, projectViewKey) ?? null;

  const pages = useMemo<MenuPageDefinition[]>(
    () => [
      {
        id: PROJECT_GROUP_MENU_PAGE_ID,
        title: t("sidebar.projectGroups.moveToGroup"),
        content: (
          <>
            {visibleGroups.map((candidate) => (
              <ProjectGroupOption
                key={candidate.id}
                projectViewKey={projectViewKey}
                group={candidate}
                selected={candidate.id === group?.id}
              />
            ))}
            <NewProjectGroupOption projectViewKey={projectViewKey} />
          </>
        ),
      },
    ],
    [group?.id, projectViewKey, t, visibleGroups],
  );

  return { group, pages };
}
