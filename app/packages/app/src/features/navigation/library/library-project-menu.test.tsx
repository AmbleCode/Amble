/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { router } from "expo-router";
const confirmation = vi.hoisted(() => vi.fn(async () => false));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: confirmation }));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn().mockResolvedValue(null),
    setItem: vi.fn().mockResolvedValue(undefined),
    removeItem: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("@/contexts/toast-context", () => {
  const toastMock = {
    useToast: () => ({ show: vi.fn(), error: vi.fn(), success: vi.fn() }),
  };
  return { ...toastMock, useOptionalToast: toastMock.useToast };
});

vi.mock("@/workspace/open-in-file-manager/menu-item", () => ({
  OpenInFileManagerMenuItem: () => null,
}));

// The real host runtime does not load in the jsdom project; only the removal client lookup is
// reached from this menu.
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({ getClient: () => null }),
}));

// The local-daemon query needs a react-query provider; this menu only reads the id.
vi.mock("@/hooks/use-is-local-daemon", () => ({
  useLocalDaemonServerId: () => "host-local",
}));

vi.mock("@/components/ui/menu", async () => {
  const { Pressable, Text, View } = await import("react-native");
  const Passthrough = View;
  return {
    MenuRoot: Passthrough,
    MenuTrigger: Passthrough,
    MenuSurface: Passthrough,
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
    MenuSubTrigger: ({ children, testID }: { children?: React.ReactNode; testID?: string }) => (
      <Pressable testID={testID}>
        <Text>{children}</Text>
      </Pressable>
    ),
    MenuLabel: Passthrough,
    MenuSeparator: () => null,
    MenuHint: Passthrough,
  };
});

import { useSidebarOrderStore } from "@/stores/sidebar-order-store";
import { LibraryProjectMenu } from "./library-project-menu";
import type { LibraryProjectView } from "./model";
// Icon upload/persistence has its own browser coverage; these tests own the other menu actions.
vi.mock("@/projects/icon-menu", () => ({ ProjectIconMenuItems: () => null }));

function makeProject(overrides: Partial<LibraryProjectView> = {}): LibraryProjectView {
  return {
    viewKey: '["host-a","proj-1"]',
    name: "amble",
    projectKind: "git",
    iconWorkingDir: "/tmp/amble",
    hosts: [{ serverId: "host-a", projectId: "proj-1", iconWorkingDir: "/tmp/amble" }],
    onlineHostCount: 1,
    workspaces: [],
    workspaceCount: 1,
    statusBucket: "done",
    statusKnown: true,
    statusIncomplete: false,
    running: false,
    runningScripts: false,
    needsInput: false,
    ready: false,
    failed: false,
    hasAttention: false,
    attentionCount: 0,
    needsInputCount: 0,
    failedCount: 0,
    readyCount: 0,
    lastActivityAt: null,
    ...overrides,
  };
}

beforeEach(async () => {
  confirmation.mockClear();
  await i18n.changeLanguage("en");
  act(() => {
    useSidebarOrderStore.setState({ projectOrder: [], pinnedProjectKeys: [] });
  });
  vi.mocked(router.navigate).mockClear();
});
afterEach(cleanup);

describe("Library project actions", () => {
  it("offers New workspace and confirmed removal for a project with no workspaces", async () => {
    const project = makeProject({ workspaceCount: 0, workspaces: [] });
    const view = render(<LibraryProjectMenu project={project} />);
    fireEvent.click(view.getByTestId(`library-project-menu-new-workspace-${project.viewKey}`));
    expect(router.navigate).toHaveBeenCalledWith(expect.stringContaining("projectId=proj-1"));
    fireEvent.click(view.getByTestId(`library-project-menu-remove-${project.viewKey}`));
    await act(async () => {});
    expect(confirmation).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Remove project?",
        destructive: true,
      }),
    );
    expect(view.getByTestId(`library-project-menu-remove-${project.viewKey}`)).toBeTruthy();
  });
  it("pins and unpins through the existing sidebar preference", () => {
    const project = makeProject();
    const view = render(<LibraryProjectMenu project={project} />);
    fireEvent.click(view.getByTestId(`library-project-menu-pin-${project.viewKey}`));
    expect(useSidebarOrderStore.getState().pinnedProjectKeys).toEqual([project.viewKey]);

    act(() => {
      useSidebarOrderStore.setState({ pinnedProjectKeys: [project.viewKey] });
    });
    fireEvent.click(view.getByTestId(`library-project-menu-pin-${project.viewKey}`));
    expect(useSidebarOrderStore.getState().pinnedProjectKeys).toEqual([]);
  });

  it("starts a new workspace for the project through the existing route", () => {
    const project = makeProject();
    const view = render(<LibraryProjectMenu project={project} />);
    fireEvent.click(view.getByTestId(`library-project-menu-new-workspace-${project.viewKey}`));
    expect(router.navigate).toHaveBeenCalledWith(expect.stringContaining("/new?serverId=host-a"));
    expect(router.navigate).toHaveBeenCalledWith(expect.stringContaining("projectId=proj-1"));
  });

  it("opens the project settings and offers removal", () => {
    const project = makeProject();
    const view = render(<LibraryProjectMenu project={project} />);
    fireEvent.click(view.getByTestId(`library-project-menu-open-settings-${project.viewKey}`));
    expect(router.navigate).toHaveBeenCalledWith("/settings/hosts/host-a/projects/proj-1");
    expect(view.getByTestId(`library-project-menu-remove-${project.viewKey}`)).toBeTruthy();
  });
});
