// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { TFunction } from "i18next";
import { buildStatusGroups } from "@/hooks/sidebar-status-view-model";
import {
  splitPinnedSidebarGroups,
  type PinnedSidebarGroups,
  type PinnedSidebarKeys,
} from "@/hooks/use-sidebar-pins";
import type {
  SidebarProjectEntry,
  SidebarWorkspaceEntry,
} from "@/hooks/use-sidebar-workspaces-list";
import type { SidebarGroupMode } from "@/stores/sidebar-view-store";
import {
  resolveSidebarProjectIconTargets,
  type SidebarProjectIconTarget,
} from "@/utils/sidebar-project-row-model";
import {
  buildSidebarShortcutSections,
  type SidebarShortcutModel,
  type SidebarShortcutSection,
} from "@/utils/sidebar-shortcuts";
import { i18n } from "@/i18n/i18next";
import {
  compareWorkspaceLabelKeys,
  firstWorkspaceLabel,
  sortProjectWorkspacesByLabel,
} from "./workspace-label-sort";
import { statusWorkspaceGroups, type SidebarWorkspaceGroup } from "./sidebar-labels";
import type { SidebarWorkspaceSort } from "@/stores/sidebar-view-store";

export interface SidebarProjection {
  pinnedGroups: PinnedSidebarGroups;
  workspaceGroups: SidebarWorkspaceGroup[];
  /**
   * The project icons this projection needs fetched, keyed by `projectViewKey` — one per project,
   * whatever the mode groups by. It sits here rather than beside `useProjectIcons` in the list
   * because it is the same `projects` the rows above are projected from: a mode that renders a
   * row can only ever ask for an icon this list already covers. It used to be derived in the
   * list, under a `groupMode === "status"` gate written when status was the only mode that put
   * icons on rows.
   */
  projectIconTargets: SidebarProjectIconTarget[];
  shortcutModel: SidebarShortcutModel;
}

export interface SidebarProjectionInput {
  projects: SidebarProjectEntry[];
  pinnedKeys: PinnedSidebarKeys;
  pinnedWorkspaceOrder: string[];
  workspaceEntriesByKey: ReadonlyMap<string, SidebarWorkspaceEntry>;
  projectNamesByViewKey: Map<string, string>;
  /** Per-project opt-in to label order; falls back to the global label sort. */
  projectLabelGrouping?: Readonly<Record<string, boolean>>;
  workspaceSort?: SidebarWorkspaceSort;
  groupMode: SidebarGroupMode;
  pinnedCollapsed: boolean;
  collapsedProjectKeys: ReadonlySet<string>;
  collapsedWorkspaceGroupKeys: ReadonlySet<string>;
  t: TFunction;
}

export function buildSidebarProjection(input: SidebarProjectionInput): SidebarProjection {
  // Label order only reorders rows inside a project, so it is a project-mode concern.
  const projects =
    input.groupMode === "project"
      ? sortProjectWorkspacesByLabel(
          input.projects,
          input.workspaceEntriesByKey,
          (key) => input.projectLabelGrouping?.[key] ?? input.workspaceSort === "label",
        )
      : input.projects;
  const pinnedGroups = splitPinnedSidebarGroups({
    projects,
    keys: input.pinnedKeys,
    pinnedWorkspaceOrder: input.pinnedWorkspaceOrder,
  });
  const pinnedWorkspaceKeys = new Set(input.pinnedKeys.pinnedWorkspaceKeys);
  const unpinnedWorkspaces = Array.from(input.workspaceEntriesByKey.values()).filter(
    (workspace) => !pinnedWorkspaceKeys.has(workspace.workspaceKey),
  );
  // One switch decides both what the list groups by and what the keyboard shortcuts walk, so the
  // two cannot disagree and a new grouping mode is a compile error here rather than a silent
  // fall-through to the project rows.
  const workspaceGroups = buildWorkspaceGroups(input, unpinnedWorkspaces);

  const sections: SidebarShortcutSection[] = [];
  if (!input.pinnedCollapsed) {
    sections.push({ workspaces: pinnedGroups.pinnedChats });
  }
  if (input.groupMode === "project") {
    sections.push(
      ...pinnedGroups.unpinnedProjects.map((project) => ({
        workspaces: project.workspaces,
        collapsed: input.collapsedProjectKeys.has(project.viewKey),
      })),
    );
  } else {
    sections.push(
      ...workspaceGroups.map((group) => ({
        workspaces: group.rows,
        // A flat (ungrouped) list has no header to collapse.
        collapsed:
          group.leading.kind !== "none" && input.collapsedWorkspaceGroupKeys.has(group.key),
      })),
    );
  }

  return {
    pinnedGroups,
    workspaceGroups,
    projectIconTargets: resolveSidebarProjectIconTargets(input.projects),
    shortcutModel: buildSidebarShortcutSections({ sections }),
  };
}

/**
 * Project mode keeps its project headers and groups nothing; status and label modes group the
 * rows; none is one flat list.
 */
function buildWorkspaceGroups(
  input: SidebarProjectionInput,
  unpinnedWorkspaces: SidebarWorkspaceEntry[],
): SidebarWorkspaceGroup[] {
  switch (input.groupMode) {
    case "project":
      return [];
    case "none":
      return [{ key: "ungrouped", label: "", rows: unpinnedWorkspaces, leading: { kind: "none" } }];
    case "label": {
      const groups = new Map<string, SidebarWorkspaceGroup>();
      for (const workspace of unpinnedWorkspaces) {
        const labelKey = firstWorkspaceLabel(workspace.labels);
        let group = groups.get(labelKey);
        if (!group) {
          group = {
            key: `label:${labelKey}`,
            label:
              (workspace.labels ?? [])
                .find((name) => firstWorkspaceLabel([name]) === labelKey)
                ?.trim() || i18n.t("workspaceLabels.unlabelled"),
            rows: [],
            leading: { kind: "label" },
          };
          groups.set(labelKey, group);
        }
        group.rows.push(workspace);
      }
      return [...groups.entries()]
        .sort(([a], [b]) => compareWorkspaceLabelKeys(a, b))
        .map(([, group]) => group);
    }
    case "status":
      return statusWorkspaceGroups(
        buildStatusGroups(unpinnedWorkspaces, input.projectNamesByViewKey, input.t),
      );
  }
}
