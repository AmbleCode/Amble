/**
 * @vitest-environment jsdom
 */
import React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useProjectGroupMenuModel } from "./project-group-menu";
import { useProjectGroups } from "@/stores/project-groups-store";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn().mockResolvedValue(null),
    setItem: vi.fn().mockResolvedValue(undefined),
    removeItem: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("@/components/ui/menu", async () => {
  const { Pressable, Text } = await import("react-native");
  return {
    MenuItem: ({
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

function Host({ projectViewKey }: { projectViewKey: string }) {
  const model = useProjectGroupMenuModel(projectViewKey);
  return model.pages[0]?.content ?? null;
}

describe("project group menu page", () => {
  beforeEach(() => {
    act(() => {
      useProjectGroups.setState({
        groups: [
          { id: "g1", name: "Team apps", keys: ["a", "b"] },
          { id: "g2", name: "", keys: ["x", "y"] },
        ],
      });
    });
  });

  afterEach(() => {
    cleanup();
    act(() => {
      useProjectGroups.setState({ groups: [] });
    });
  });

  it("moves the project into a chosen group", () => {
    const view = render(<Host projectViewKey="c" />);
    fireEvent.click(view.getByTestId("sidebar-project-move-to-group-option-c-g2"));
    expect(useProjectGroups.getState().groups.find((group) => group.id === "g2")?.keys).toEqual([
      "x",
      "y",
      "c",
    ]);
  });

  it("starts a new group around the project", () => {
    const view = render(<Host projectViewKey="c" />);
    fireEvent.click(view.getByTestId("sidebar-project-new-group-c"));
    const created = useProjectGroups.getState().groups.find((group) => group.keys.includes("c"));
    expect(created?.keys).toEqual(["c"]);
  });

  it("offers starting a new group when the sidebar has no groups yet", () => {
    act(() => {
      useProjectGroups.setState({ groups: [] });
    });
    const view = render(<Host projectViewKey="c" />);
    expect(view.getByTestId("sidebar-project-new-group-c")).toBeTruthy();
    expect(view.queryByTestId(/^sidebar-project-move-to-group-option-/)).toBeNull();
  });
});
