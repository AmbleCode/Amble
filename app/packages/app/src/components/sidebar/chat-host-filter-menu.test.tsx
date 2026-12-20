/**
 * @vitest-environment jsdom
 */
import React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHAT_PROJECT_VIEW_KEY } from "@/projects/chat-project";
import { useSidebarViewStore } from "@/stores/sidebar-view-store";
import { CHAT_HOST_FILTER_MENU_PAGE_ID, useChatHostFilterMenu } from "./chat-host-filter-menu";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn().mockResolvedValue(null),
    setItem: vi.fn().mockResolvedValue(undefined),
    removeItem: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => [
    { serverId: "host-a", label: "Main PC" },
    { serverId: "host-b", label: "Test Laptop" },
  ],
}));

vi.mock("@/components/hosts/host-menu-item", async () => {
  const { Pressable, Text } = await import("react-native");
  return {
    HostMenuItem: ({
      label,
      selected,
      onSelect,
      serverId,
      testID,
    }: {
      label: string;
      selected: boolean;
      onSelect: (serverId: string) => void;
      serverId: string;
      testID?: string;
    }) => (
      <Pressable
        testID={testID}
        accessibilityState={{ selected }}
        onPress={() => onSelect(serverId)}
      >
        <Text>{label}</Text>
      </Pressable>
    ),
  };
});

vi.mock("@/components/ui/menu", async () => {
  const { Pressable, Text } = await import("react-native");
  return {
    MenuItem: ({
      children,
      selected,
      onSelect,
      testID,
    }: {
      children?: React.ReactNode;
      selected?: boolean;
      onSelect?: () => void;
      testID?: string;
    }) => (
      <Pressable testID={testID} accessibilityState={{ selected }} onPress={onSelect}>
        <Text>{children}</Text>
      </Pressable>
    ),
  };
});

function Host({ projectViewKey }: { projectViewKey: string }) {
  const model = useChatHostFilterMenu(projectViewKey);
  return (
    <div data-enabled={String(model.enabled)} data-active={String(model.active)}>
      {model.pages.find((page) => page.id === CHAT_HOST_FILTER_MENU_PAGE_ID)?.content}
    </div>
  );
}

describe("Chats computer filter menu", () => {
  beforeEach(() => {
    act(() => {
      useSidebarViewStore.setState({ hostFilters: [] });
    });
  });

  afterEach(() => {
    cleanup();
    act(() => {
      useSidebarViewStore.setState({ hostFilters: [] });
    });
  });

  it("is offered only for the shared Chats group when more than one computer is present", () => {
    const chats = render(<Host projectViewKey={CHAT_PROJECT_VIEW_KEY} />);
    expect(chats.container.firstElementChild?.getAttribute("data-enabled")).toBe("true");
    expect(chats.getByTestId("sidebar-chat-host-filter-host-a")).toBeTruthy();
    expect(chats.getByTestId("sidebar-chat-host-filter-host-b")).toBeTruthy();
    cleanup();
    const other = render(<Host projectViewKey="repo" />);
    expect(other.container.firstElementChild?.getAttribute("data-enabled")).toBe("false");
    expect(other.queryByTestId("sidebar-chat-host-filter-all")).toBeNull();
  });

  it("filters the Chats list to a chosen computer and back to all computers", () => {
    const view = render(<Host projectViewKey={CHAT_PROJECT_VIEW_KEY} />);
    fireEvent.click(view.getByTestId("sidebar-chat-host-filter-host-b"));
    expect(useSidebarViewStore.getState().hostFilters).toEqual(["host-b"]);
    fireEvent.click(view.getByTestId("sidebar-chat-host-filter-host-a"));
    expect(useSidebarViewStore.getState().hostFilters).toEqual(["host-b", "host-a"]);
    fireEvent.click(view.getByTestId("sidebar-chat-host-filter-all"));
    expect(useSidebarViewStore.getState().hostFilters).toEqual([]);
  });
});
