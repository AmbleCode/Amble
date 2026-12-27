/** @vitest-environment jsdom */
import React, { type ReactNode } from "react";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/render-with-registries";
import { afterEach, expect, it, vi } from "vitest";
import { WorkspaceHeaderMenuDesktop, WorkspaceHeaderMenuMobile } from "./workspace-header-menu";

const Passthrough = vi.hoisted(
  () =>
    ({ children }: { children?: ReactNode }) =>
      children ?? null,
);
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: Passthrough,
  DropdownMenuContent: Passthrough,
  DropdownMenuTrigger: () => null,
  DropdownMenuLabel: Passthrough,
  DropdownMenuSeparator: () => null,
  DropdownMenuItem: ({ testID, onSelect }: { testID?: string; onSelect?: () => void }) => (
    <button type="button" data-testid={testID} onClick={onSelect} />
  ),
}));
// Release build: the entry switches are read without loading the Expo runtime.
vi.mock("@/constants/build-profile", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/build-profile")>()),
  isDevelopmentBuild: false,
}));
vi.mock("react-native", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-native")>()),
  View: Passthrough,
}));
vi.mock("react-native-unistyles", () => ({
  StyleSheet: { create: () => ({}) },
  withUnistyles: () => () => null,
}));
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("expo-router", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("@/features/navigation/product-navigation", () => ({
  WorkspaceOpenAppMenuItem: () => null,
}));
vi.mock("@/features/pairing/pair-device", () => ({ ShareAppDropdownItem: () => null }));
vi.mock("@/components/ui/icon-button-chrome", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/ui/icon-button-chrome")>()),
  extraMutedIconColorMapping: () => ({}),
  iconButtonChromeGlyphSize: () => 16,
  iconButtonChromeStyle: () => [],
  useIconButtonChromeStyle: () => [],
}));
vi.mock("@/components/terminal-profile-icon", () => ({ TerminalProfileIcon: () => null }));
vi.mock("@/workspace/use-workspace-archive-action", () => ({
  useWorkspaceArchiveAction: () => ({ canArchive: false, archive: () => false }),
}));
vi.mock("@/hooks/use-daemon-config", () => ({ useDaemonConfig: () => ({ config: null }) }));
vi.mock("@/utils/host-routes", () => ({ buildSettingsHostSectionRoute: () => "/settings" }));
vi.mock("@/screens/workspace/scripts", () => ({
  useWorkspaceScriptsMenuPages: () => ({ pages: [], needsAttention: false, trigger: null }),
}));
vi.mock("@/plugins", () => ({ usePluginWorkspaceMenu: () => ({ pages: [], rows: [] }) }));
vi.mock("@/git/workspace-actions", () => ({ WorkspaceGitMenuItems: () => null }));
// A workspace whose computer offers every workspace tool, so only the switch hides the entry.
vi.mock("@/stores/session-store", () => {
  const state = {
    sessions: {
      host: {
        workspaces: new Map([["workspace", {}]]),
        serverInfo: {
          features: { workspaceBoard: true, workspaceEnvironments: true, workspaceCleanup: true },
        },
      },
    },
  };
  // The store hooks read it as a zustand store, so it carries the store surface too.
  const useSessionStore = Object.assign(
    (select: (value: typeof state) => unknown) => select(state),
    {
      getState: () => state,
      getInitialState: () => state,
      subscribe: () => () => {},
    },
  );
  return { useSessionStore };
});
vi.mock("@/features/agent-session/compare-implementations", () => ({
  ComparisonMenuItem: () => null,
}));

afterEach(cleanup);

it("offers no Review result, Project context, Workspace tools or Publish entry", () => {
  const noop = () => {};
  const props = {
    workspace: { serverId: "host", workspaceId: "workspace", key: "host:workspace" },
    currentBranchName: null,
    showWorkspaceSetup: false,
    importAgentDisabled: false,
    copyPathDisabled: false,
    onOpenImportSheet: noop,
    onOpenProjectContext: noop,
    onOpenPublish: noop,
    onCopyWorkspacePath: noop,
    onCopyBranchName: noop,
    onOpenSetupTab: noop,
  } as unknown as React.ComponentProps<typeof WorkspaceHeaderMenuDesktop>;
  render(<WorkspaceHeaderMenuDesktop {...props} />);
  expect(screen.queryByTestId("workspace-header-review-packet")).toBeNull();
  expect(screen.queryByTestId("workspace-header-dependency-alerts")).toBeNull();
  expect(screen.queryByTestId("workspace-header-project-context")).toBeNull();
  expect(screen.queryByTestId("workspace-header-workspace-tools")).toBeNull();
  expect(screen.queryByTestId("workspace-header-publish")).toBeNull();
});

it("offers Previews only when the workspace hands it an opener", () => {
  const onOpenPreviews = vi.fn();
  const props = {
    workspace: { serverId: "host", workspaceId: "workspace", key: "host:workspace" },
  } as unknown as React.ComponentProps<typeof WorkspaceHeaderMenuDesktop>;
  const view = render(<WorkspaceHeaderMenuDesktop {...props} />);
  expect(screen.queryByTestId("workspace-header-previews")).toBeNull();
  view.rerender(<WorkspaceHeaderMenuDesktop {...props} onOpenPreviews={onOpenPreviews} />);
  fireEvent.click(screen.getByTestId("workspace-header-previews"));
  expect(onOpenPreviews).toHaveBeenCalledOnce();
});

it("offers Previews in the phone header menu when the workspace has scripts", () => {
  const onOpenPreviews = vi.fn();
  const props = {
    workspace: { serverId: "host", workspaceId: "workspace", key: "host:workspace" },
    workspaceDirectory: null,
    scripts: {},
    showCreateBrowserTab: false,
    createTerminalDisabled: false,
    onCreateTerminalWithProfile: () => {},
    onCreateBrowser: () => {},
    currentBranchName: null,
    showWorkspaceSetup: false,
    importAgentDisabled: false,
    copyPathDisabled: false,
    onOpenImportSheet: () => {},
    onOpenCopyWorkspacePath: () => {},
    onOpenCopyBranchName: () => {},
    onOpenSetupTab: () => {},
    onOpenPreviews,
  } as unknown as React.ComponentProps<typeof WorkspaceHeaderMenuMobile>;
  render(<WorkspaceHeaderMenuMobile {...props} />);
  fireEvent.click(screen.getByTestId("workspace-header-previews"));
  expect(onOpenPreviews).toHaveBeenCalledOnce();
});
