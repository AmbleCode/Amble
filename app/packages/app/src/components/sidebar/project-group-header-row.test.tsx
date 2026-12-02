/**
 * @vitest-environment jsdom
 */
import React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectGroupHeaderRow } from "./project-group-header-row";
import { useProjectGroups } from "@/stores/project-groups-store";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn().mockResolvedValue(null),
    setItem: vi.fn().mockResolvedValue(undefined),
    removeItem: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("expo-haptics", () => ({
  selectionAsync: vi.fn().mockResolvedValue(undefined),
  impactAsync: vi.fn().mockResolvedValue(undefined),
  ImpactFeedbackStyle: { Medium: "medium" },
}));

vi.mock("@/components/sidebar/use-long-press-drag-interaction", () => ({
  useLongPressDragInteraction: () => ({
    didLongPressRef: { current: false },
    handleLongPress: () => {},
    handlePressIn: () => {},
    handleTouchMove: () => {},
    handlePressOut: () => {},
  }),
}));

vi.mock("@/components/rename-modal", async () => {
  const { Pressable, Text } = await import("react-native");
  return {
    AdaptiveRenameModal: ({
      visible,
      onSubmit,
      testID,
    }: {
      visible: boolean;
      onSubmit: (value: string) => void;
      testID?: string;
    }) =>
      visible ? (
        <Pressable testID={`${testID}-submit`} onPress={() => onSubmit("Renamed group")}>
          <Text>submit</Text>
        </Pressable>
      ) : null,
  };
});

vi.mock("@/components/ui/dropdown-menu", async () => {
  const { Pressable, Text, View } = await import("react-native");
  return {
    DropdownMenu: ({ children }: { children?: React.ReactNode }) => <View>{children}</View>,
    DropdownMenuTrigger: ({
      children,
      accessibilityLabel,
    }: {
      children?: React.ReactNode | ((state: { hovered?: boolean }) => React.ReactNode);
      accessibilityLabel?: string;
    }) => (
      <Pressable accessibilityLabel={accessibilityLabel}>
        {typeof children === "function" ? children({ hovered: false }) : children}
      </Pressable>
    ),
    DropdownMenuContent: ({ children }: { children?: React.ReactNode }) => <View>{children}</View>,
    DropdownMenuItem: ({
      children,
      onSelect,
      testID,
    }: {
      children?: React.ReactNode;
      onSelect?: () => void;
      testID?: string;
    }) => (
      <Pressable testID={testID} onPress={onSelect}>
        <Text>{children}</Text>
      </Pressable>
    ),
  };
});

const GROUP_ID = "group-1";
const GROUP = { id: GROUP_ID, name: "Team apps", keys: ["a", "b"] };
const noop = () => {};

function seedGroup(name = "Team apps") {
  act(() => {
    useProjectGroups.setState({ groups: [{ id: GROUP_ID, name, keys: ["a", "b"] }] });
  });
}

function renderHeader(overrides?: { collapsed?: boolean }) {
  const onToggleCollapsed = vi.fn();
  const view = render(
    <ProjectGroupHeaderRow
      group={GROUP}
      collapsed={overrides?.collapsed ?? false}
      onToggleCollapsed={onToggleCollapsed}
      drag={noop}
      isDragging={false}
    />,
  );
  return { view, onToggleCollapsed };
}

describe("project group header row", () => {
  beforeEach(() => {
    seedGroup();
  });

  afterEach(() => {
    cleanup();
    act(() => {
      useProjectGroups.setState({ groups: [] });
    });
  });

  it("renders the resolved name and toggles collapse on press", () => {
    const { view, onToggleCollapsed } = renderHeader();
    expect(view.getByText("Team apps")).toBeTruthy();
    fireEvent.click(view.getByTestId(`sidebar-project-group-${GROUP_ID}`));
    expect(onToggleCollapsed).toHaveBeenCalledTimes(1);
  });

  it("renames the group from its menu", () => {
    const { view } = renderHeader();
    fireEvent.click(view.getByTestId(`sidebar-project-group-rename-action-${GROUP_ID}`));
    fireEvent.click(view.getByTestId(`sidebar-project-group-rename-${GROUP_ID}-submit`));
    expect(useProjectGroups.getState().groups[0]?.name).toBe("Renamed group");
  });

  it("dissolves the group from its menu", () => {
    const { view } = renderHeader();
    fireEvent.click(view.getByTestId(`sidebar-project-group-ungroup-${GROUP_ID}`));
    expect(useProjectGroups.getState().groups).toEqual([]);
  });
});
