import { beforeEach, expect, test, vi } from "vitest";
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async () => null,
    setItem: async () => {},
    removeItem: async () => {},
  },
}));
import { useSidebarViewStore } from "@/stores/sidebar-view-store";
import { useSidebarCollapsedSectionsStore } from "@/stores/sidebar-collapsed-sections-store";
import { useProjectGroups } from "@/stores/project-groups-store";
import { useWorkspaceGroups } from "@/stores/workspace-groups-store";
import {
  applySidebarPreferences,
  readSidebarPreferences,
  subscribeSidebarPreferences,
} from "./model";
const k = (...parts: string[]) => JSON.stringify(parts);
beforeEach(() => {
  useSidebarViewStore.setState({
    groupMode: "project",
    workspaceSort: "manual",
    showBackground: false,
    hostFilters: [],
    projectFilters: [],
    labelFilter: { labels: [] },
    projectLabelGrouping: {},
  });
  useSidebarCollapsedSectionsStore.setState({
    collapsedProjectKeys: new Set(),
    collapsedProjectGroupIds: new Set(),
    collapsedWorkspaceGroupKeys: new Set(),
    collapsedPinned: false,
    collapsedPrimaryNav: true,
  });
  useProjectGroups.setState({ groups: [] });
  useWorkspaceGroups.setState({ projects: {} });
});
test("all supported grouping/filter/expansion preferences round-trip through existing stores", () => {
  useSidebarViewStore.setState({
    groupMode: "label",
    workspaceSort: "label",
    showBackground: true,
    hostFilters: ["host"],
    projectFilters: ["project"],
    labelFilter: { labels: ["urgent", ""] },
    projectLabelGrouping: { project: false },
  });
  useSidebarCollapsedSectionsStore.setState({
    collapsedProjectKeys: new Set(["project"]),
    collapsedProjectGroupIds: new Set(["group"]),
    collapsedWorkspaceGroupKeys: new Set(["host:working"]),
    collapsedPinned: true,
  });
  useProjectGroups.setState({
    groups: [{ id: "group", name: "Long project group", keys: ["project"] }],
  });
  const original = readSidebarPreferences();
  const entries = Object.fromEntries(
    Object.entries(original).map(([key, value]) => [key, { value, clock: 1, sourceId: "remote" }]),
  );
  useSidebarViewStore.setState({ groupMode: "none", hostFilters: [], projectLabelGrouping: {} });
  useSidebarCollapsedSectionsStore.setState({
    collapsedProjectKeys: new Set(["stale"]),
    collapsedPinned: false,
  });
  useProjectGroups.setState({ groups: [] });
  applySidebarPreferences(entries);
  expect(readSidebarPreferences()).toEqual(original);
  expect(useSidebarCollapsedSectionsStore.getState().collapsedPrimaryNav).toBe(true);
  expect(Object.keys(original).some((key) => /draft|route|pane|order/i.test(key))).toBe(false);
});
test("tombstones expand sections and remove per-project overrides", () => {
  useSidebarCollapsedSectionsStore.setState({ collapsedProjectKeys: new Set(["project"]) });
  useSidebarViewStore.setState({ projectLabelGrouping: { project: true } });
  applySidebarPreferences({
    [k("section", "project", "project")]: { value: null, clock: 2, sourceId: "r" },
    [k("labelGrouping", "project")]: { value: null, clock: 2, sourceId: "r" },
  });
  expect(useSidebarCollapsedSectionsStore.getState().collapsedProjectKeys.size).toBe(0);
  expect(useSidebarViewStore.getState().projectLabelGrouping).toEqual({});
});
test("unknown keys and invalid field values cannot change other settings or routes", () => {
  applySidebarPreferences({
    [k("view", "groupMode")]: { value: "bad", clock: 1, sourceId: "r" },
    [k("view", "__proto__")]: { value: true, clock: 1, sourceId: "r" },
    [k("view", "route")]: { value: "/elsewhere", clock: 1, sourceId: "r" },
    [k("groups")]: {
      value: [{ id: "g", name: "x".repeat(61), keys: ["p"] }],
      clock: 1,
      sourceId: "r",
    },
  });
  expect(useSidebarViewStore.getState().groupMode).toBe("project");
  expect(useProjectGroups.getState().groups).toEqual([]);
  expect(useSidebarViewStore.getState()).not.toHaveProperty("route");
});
test("subscription observes each existing owner and disposes all listeners", () => {
  const listener = vi.fn();
  const stop = subscribeSidebarPreferences(listener);
  useSidebarViewStore.getState().setGroupMode("status");
  useSidebarCollapsedSectionsStore.getState().togglePinnedCollapsed();
  useProjectGroups.getState().createGroupForProject("project");
  expect(listener).toHaveBeenCalledTimes(3);
  stop();
  useSidebarViewStore.getState().setGroupMode("none");
  expect(listener).toHaveBeenCalledTimes(3);
});

test("workspace groups travel between devices, including the removal of the last one", () => {
  const listener = vi.fn();
  const stop = subscribeSidebarPreferences(listener);
  const groups = [{ id: "g", name: "Group", keys: ["host:workspace"] }];
  useWorkspaceGroups.setState({ projects: { project: groups } });
  stop();
  expect(listener).toHaveBeenCalled();
  expect(readSidebarPreferences()[k("workspaceGroups", "project")]).toEqual(groups);

  const entry = (value: typeof groups) => ({
    [k("workspaceGroups", "project")]: { value, clock: 1, sourceId: "remote" },
  });
  useWorkspaceGroups.setState({ projects: {} });
  applySidebarPreferences(entry(groups));
  expect(useWorkspaceGroups.getState().projects).toEqual({ project: groups });
  // A document that says nothing about a project leaves this device's groups alone.
  applySidebarPreferences({});
  expect(useWorkspaceGroups.getState().projects).toEqual({ project: groups });
  applySidebarPreferences(entry([]));
  expect(useWorkspaceGroups.getState().projects).toEqual({ project: [] });
});
