/**
 * @vitest-environment jsdom
 */
import React, { type ReactNode } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SidebarSectionView, type SidebarSectionCallbacks } from "./sidebar-section";
import type { SidebarSection } from "./types";

const selection = vi.hoisted(() => {
  let key: string | null = null;
  const listeners = new Set<() => void>();
  const store = {
    getEffectiveKey: () => key,
    subscribeKeys: (_keys: readonly string[], listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return {
    store,
    open(next: string | null) {
      key = next;
      for (const listener of listeners) listener();
    },
  };
});

vi.mock("./model-provider", () => ({
  useSidebarModelStores: () => ({ selectionStore: selection.store }),
}));
vi.mock("./sidebar-header", () => ({ SidebarHeader: () => null }));
vi.mock("./sidebar-workspace-row", () => ({ SidebarWorkspaceRow: () => null }));
vi.mock("./sidebar-drag-sequence", () => ({ SidebarDragSequence: () => null }));
vi.mock("@/components/sidebar/empty-states", () => ({
  SidebarFilterEmptyState: () => null,
  SidebarProjectEmptyState: () => null,
}));
vi.mock("@/components/sidebar-agent-list-skeleton", () => ({
  SidebarAgentListSkeleton: () => null,
}));
vi.mock("@/components/sidebar/sidebar-group-link", () => ({
  SidebarGroupLink: () => null,
  SidebarShowMoreLink: () => null,
}));
vi.mock("@/components/sidebar/sidebar-list-scroll", () => ({
  useSidebarGroupReveal: () => ({}),
}));
vi.mock("@/components/sidebar/project-group-drag", () => ({
  ProjectGroupDragCell: ({ children }: { children: (handle: undefined) => ReactNode }) =>
    children(undefined),
  ProjectGroupDragSurface: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/sidebar/project-group-header-row", async () => {
  const { View } = await import("react-native");
  return {
    ProjectGroupHeaderRow: (props: { holdsSelection: boolean; status: string | null }) => (
      <View testID={`header-${String(props.holdsSelection)}-${String(props.status)}`} />
    ),
  };
});

const noop = () => {};
const callbacks = { onToggleProjectGroup: noop } as unknown as SidebarSectionCallbacks;

const section: SidebarSection = {
  key: "projectGroup:g",
  orderKey: null,
  expandKey: null,
  layout: "projectGroup",
  projectGroup: {
    group: { id: "g", name: "Group", keys: ["a"] },
    collapsed: true,
    memberKeys: ["a"],
    status: "running",
    hiddenWorkspaceKeys: ["srv:inside"],
  },
  header: null,
  rows: null,
  body: [{ kind: "sections", items: [], order: null }],
};

describe("folded project group", () => {
  afterEach(() => {
    cleanup();
    selection.open(null);
  });

  it("is shaded only while the open workspace is inside it", () => {
    const view = render(<SidebarSectionView section={section} callbacks={callbacks} />);
    expect(view.getByTestId("header-false-running")).toBeTruthy();

    act(() => selection.open("srv:inside"));
    expect(view.getByTestId("header-true-running")).toBeTruthy();

    act(() => selection.open("srv:elsewhere"));
    expect(view.getByTestId("header-false-running")).toBeTruthy();
  });
});
