import type { SidebarSyncEntries, SidebarSyncValue } from "@getpaseo/protocol/sidebar-sync";
import { z } from "zod";
import { SIDEBAR_SORTS } from "@/components/sidebar/sidebar-sort";
import { useSidebarViewStore } from "@/stores/sidebar-view-store";
import { useSidebarCollapsedSectionsStore } from "@/stores/sidebar-collapsed-sections-store";
import {
  normalizeProjectGroups,
  ProjectGroupsSchema,
  useProjectGroups,
} from "@/stores/project-groups-store";
import { useWorkspaceGroups, WorkspaceGroupListSchema } from "@/stores/workspace-groups-store";
import { applyListPreferences, readListPreferences, subscribeListPreferences } from "./lists";

export type SidebarPreferences = Record<string, SidebarSyncValue>;
const key = (...parts: string[]) => JSON.stringify(parts);
function decodeKey(encoded: string): string[] | null {
  try {
    const parts: unknown = JSON.parse(encoded);
    return Array.isArray(parts) && parts.every((part) => typeof part === "string") ? parts : null;
  } catch {
    return null;
  }
}
const fields = {
  workspaceSort: z.enum(SIDEBAR_SORTS),
  groupMode: z.enum(["project", "status", "label", "none"]),
  showBackground: z.boolean(),
  hostFilters: z.array(z.string()),
  projectFilters: z.array(z.string()),
} as const;
type View = Partial<ReturnType<typeof useSidebarViewStore.getState>>;
function applyViewField(view: View, scope: string, value: SidebarSyncValue) {
  if (!Object.hasOwn(fields, scope)) return;
  const parsed = fields[scope as keyof typeof fields].safeParse(value);
  if (parsed.success) Object.assign(view, { [scope]: parsed.data });
}
function applyGroups(value: SidebarSyncValue) {
  const parsed = ProjectGroupsSchema.safeParse({ groups: value });
  if (parsed.success)
    useProjectGroups.setState({ groups: normalizeProjectGroups(parsed.data.groups) });
}

function applyWorkspaceGroups(project: string, value: SidebarSyncValue) {
  const parsed = WorkspaceGroupListSchema.safeParse(value);
  if (parsed.success)
    useWorkspaceGroups.setState((state) => ({
      projects: { ...state.projects, [project]: parsed.data },
    }));
}

/** Project folders are one entry; the groups inside a project are one entry per project. */
function applyGroupEntry([kind, project, ...rest]: string[], value: SidebarSyncValue) {
  if (rest.length > 0) return;
  if (kind === "groups" && project === undefined) applyGroups(value);
  if (kind === "workspaceGroups" && project !== undefined) applyWorkspaceGroups(project, value);
}

export function readSidebarPreferences(): SidebarPreferences {
  const view = useSidebarViewStore.getState();
  const collapsed = useSidebarCollapsedSectionsStore.getState();
  const result: SidebarPreferences = {
    [key("groups")]: useProjectGroups.getState().groups,
    [key("labels")]: view.labelFilter.labels,
    [key("section", "pinned")]: collapsed.collapsedPinned,
    ...readListPreferences(),
  };
  for (const [project, groups] of Object.entries(useWorkspaceGroups.getState().projects))
    result[key("workspaceGroups", project)] = groups;
  for (const field of Object.keys(fields) as Array<keyof typeof fields>)
    result[key("view", field)] = view[field];
  for (const [project, value] of Object.entries(view.projectLabelGrouping ?? {}))
    result[key("labelGrouping", project)] = value;
  for (const [scope, keys] of [
    ["project", collapsed.collapsedProjectKeys],
    ["projectGroup", collapsed.collapsedProjectGroupIds],
    ["workspaceGroup", collapsed.collapsedWorkspaceGroupKeys],
  ] as const)
    for (const section of keys) result[key("section", scope, section)] = true;
  return result;
}

/** Applies presentation only. Primary navigation, panes, drafts and routes stay local. */
export function applySidebarPreferences(entries: SidebarSyncEntries): void {
  const view: View = {};
  const collapsedProjectKeys = new Set<string>();
  const collapsedProjectGroupIds = new Set<string>();
  const collapsedWorkspaceGroupKeys = new Set<string>();
  const sections = new Map([
    ["project", collapsedProjectKeys],
    ["projectGroup", collapsedProjectGroupIds],
    ["workspaceGroup", collapsedWorkspaceGroupKeys],
  ]);
  const projectLabelGrouping: Record<string, boolean> = {};
  let collapsedPinned = false;
  for (const [encoded, { value }] of Object.entries(entries)) {
    const parts = decodeKey(encoded);
    if (!parts) continue;
    const [kind, scope, section] = parts;
    if (kind === "view" && parts.length === 2) {
      applyViewField(view, scope, value);
    } else if (kind === "labels" && parts.length === 1) {
      const parsed = z.array(z.string()).safeParse(value);
      if (parsed.success) view.labelFilter = { labels: parsed.data };
    } else if (kind === "groups" || kind === "workspaceGroups") {
      applyGroupEntry(parts, value);
    } else if (kind === "labelGrouping" && parts.length === 2 && typeof value === "boolean") {
      projectLabelGrouping[scope] = value;
    } else if (kind === "section" && value === true) {
      if (scope === "pinned" && parts.length === 2) collapsedPinned = true;
      else if (parts.length === 3) {
        sections.get(scope)?.add(section);
      }
    }
  }
  useSidebarViewStore.setState({ ...view, projectLabelGrouping });
  useSidebarCollapsedSectionsStore.setState({
    collapsedProjectKeys,
    collapsedProjectGroupIds,
    collapsedWorkspaceGroupKeys,
    collapsedPinned,
  });
  applyListPreferences(entries);
}

export function subscribeSidebarPreferences(listener: () => void): () => void {
  const stops = [
    useSidebarViewStore.subscribe(listener),
    useSidebarCollapsedSectionsStore.subscribe(listener),
    useProjectGroups.subscribe(listener),
    useWorkspaceGroups.subscribe(listener),
    subscribeListPreferences(listener),
  ];
  return () => stops.forEach((stop) => stop());
}
