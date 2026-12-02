/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Text, View } from "react-native";
import type { SidebarWorkspacePlacement } from "@/hooks/use-sidebar-workspaces-list";
import { useProjectGroups } from "@/stores/project-groups-store";
import { useSidebarOrderStore } from "@/stores/sidebar-order-store";
import { beforeCellId, groupCellId, projectCellId } from "./drag.types";

const drag = { onDrop: (_source: string, _target: string) => {} };

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
  AdaptiveTextInput: () => null,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({ children }: { children: React.ReactNode }) => <Text>{children}</Text>,
}));
vi.mock("./app-tile", () => ({
  LauncherAppTile: ({ placement }: { placement: SidebarWorkspacePlacement }) => (
    <Text>{placement.projectName}</Text>
  ),
}));
vi.mock("./drag", () => ({
  LauncherDragSurface: ({
    children,
    onDrop,
  }: {
    children: React.ReactNode;
    onDrop: typeof drag.onDrop;
  }) => {
    drag.onDrop = onDrop;
    return <View>{children}</View>;
  },
  LauncherDragCell: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
}));

import { LauncherFolderSheet, type FolderDestination } from "./folder-sheet";

function createPlacement(name: string, projectViewKey: string): SidebarWorkspacePlacement {
  return { projectName: name, projectViewKey } as SidebarWorkspacePlacement;
}

const members = [createPlacement("Alpha", "host:a"), createPlacement("Beta", "host:b")];
const currentGroup = { id: "group", name: "Work", keys: ["host:a", "host:b"] };
const iconDataUriByKey = new Map<string, string | null>();
const noop = () => {};
const launcher = { cancel: noop, launch: async () => ({ status: "opened" as const }) };
const destinations: FolderDestination[] = [
  { kind: "project", projectViewKey: "host:c", beforeKey: "host:c", label: "Charlie" },
  { kind: "group", groupId: "other", beforeKey: "host:d", label: "Other" },
];

function showFolder() {
  return render(
    <LauncherFolderSheet
      group={currentGroup}
      members={members}
      destinations={destinations}
      visibleProjectKeys={["host:a", "host:b", "host:c", "host:d"]}
      visible
      iconDataUriByKey={iconDataUriByKey}
      launcher={launcher}
      launching={false}
      setLaunching={noop}
      onClose={noop}
      onDismiss={noop}
      onError={noop}
    />,
  );
}

beforeEach(() => {
  useProjectGroups.setState({
    groups: [
      { id: "group", name: "Work", keys: ["host:a", "host:b"] },
      { id: "other", name: "Other", keys: ["host:d"] },
    ],
  });
  useSidebarOrderStore.setState({
    projectOrder: ["host:a", "host:b", "offline:x", "host:c", "host:d"],
  });
});
afterEach(cleanup);

test("folder exposes distinct insertion and grouping targets", () => {
  const view = showFolder();
  expect(view.getByTestId("launcher-insert-before-host:c")).toBeTruthy();
  expect(view.getByTestId("launcher-group-target-project:host:c")).toBeTruthy();
  expect(view.getByTestId("launcher-group-target-group:other")).toBeTruthy();
});

test("dragging a member to a position ungroups it and preserves hidden project order", () => {
  showFolder();
  act(() => drag.onDrop(projectCellId("host:a"), beforeCellId("host:c")));
  expect(useProjectGroups.getState().groups[0]?.keys).toEqual(["host:b"]);
  expect(useSidebarOrderStore.getState().projectOrder).toEqual([
    "host:b",
    "host:a",
    "host:c",
    "host:d",
    "offline:x",
  ]);
});

test("dragging a member into another group keeps the destination tile in place", () => {
  showFolder();
  act(() => drag.onDrop(projectCellId("host:a"), groupCellId("other")));
  expect(useProjectGroups.getState().groups.find((group) => group.id === "other")?.keys).toEqual([
    "host:d",
    "host:a",
  ]);
  expect(useSidebarOrderStore.getState().projectOrder).toEqual([
    "host:b",
    "host:c",
    "host:d",
    "host:a",
    "offline:x",
  ]);
});
