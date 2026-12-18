/** @vitest-environment jsdom */
import React, { type ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
vi.mock("@/constants/build-profile", () => ({ isDevelopmentBuild: false }));
vi.mock("react-native", () => ({ View: Passthrough }));
vi.mock("react-native-unistyles", () => ({
  StyleSheet: { create: () => ({}) },
  withUnistyles: () => () => null,
}));
vi.mock("lucide-react-native", () => ({
  Archive: () => null,
  Copy: () => null,
  Ellipsis: () => null,
  Globe: () => null,
  Hammer: () => null,
  Import: () => null,
  MonitorPlay: () => null,
  PackageSearch: () => null,
  Settings: () => null,
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("expo-router", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("@/features/navigation/product-navigation", () => ({
  WorkspaceOpenAppMenuItem: () => null,
}));
vi.mock("@/features/pairing/pair-device", () => ({ ShareAppDropdownItem: () => null }));
vi.mock("@/components/ui/icon-button-chrome", () => ({
  extraMutedIconColorMapping: () => ({}),
  iconButtonChromeGlyphSize: () => 16,
  iconButtonChromeStyle: () => [],
  useIconButtonChromeStyle: () => [],
}));
vi.mock("@/components/terminal-profile-icon", () => ({ TerminalProfileIcon: () => null }));
vi.mock("@/hooks/use-active-workspace-archive", () => ({
  useActiveWorkspaceArchive: () => ({ canArchive: false, archive: () => {} }),
}));
vi.mock("@/hooks/use-daemon-config", () => ({ useDaemonConfig: () => ({ config: null }) }));
vi.mock("@/utils/host-routes", () => ({ buildSettingsHostSectionRoute: () => "/settings" }));
vi.mock("@/screens/workspace/scripts", () => ({
  useWorkspaceScriptsMenuPages: () => ({ pages: [], needsAttention: false, trigger: null }),
}));
vi.mock("@/plugins", () => ({ usePluginWorkspaceMenu: () => ({ pages: [], rows: [] }) }));
vi.mock("@/git/workspace-actions", () => ({ WorkspaceGitMenuItems: () => null }));
// A workspace whose computer offers every workspace tool, so only the switch hides the entry.
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: {
        host: {
          workspaces: new Map([["workspace", {}]]),
          serverInfo: {
            features: { workspaceBoard: true, workspaceEnvironments: true, workspaceCleanup: true },
          },
        },
      },
    }),
}));
vi.mock("@/features/agent-session/compare-implementations", () => ({
  ComparisonMenuItem: () => null,
}));

afterEach(cleanup);

it("offers Review result and no Project context, Workspace tools or Publish entry", () => {
  const noop = () => {};
  const props = {
    normalizedServerId: "host",
    normalizedWorkspaceId: "workspace",
    currentBranchName: null,
    showWorkspaceSetup: false,
    importAgentDisabled: false,
    copyPathDisabled: false,
    onOpenImportSheet: noop,
    onOpenProjectContext: noop,
    onOpenReviewPacket: noop,
    onOpenPublish: noop,
    onCopyWorkspacePath: noop,
    onCopyBranchName: noop,
    onOpenSetupTab: noop,
  } as unknown as React.ComponentProps<typeof WorkspaceHeaderMenuDesktop>;
  render(<WorkspaceHeaderMenuDesktop {...props} />);
  expect(screen.getByTestId("workspace-header-review-packet")).toBeTruthy();
  expect(screen.queryByTestId("workspace-header-project-context")).toBeNull();
  expect(screen.queryByTestId("workspace-header-workspace-tools")).toBeNull();
  expect(screen.queryByTestId("workspace-header-publish")).toBeNull();
});

it("offers Previews only when the workspace hands it an opener", () => {
  const onOpenPreviews = vi.fn();
  const props = {
    normalizedServerId: "host",
    normalizedWorkspaceId: "workspace",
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
    normalizedServerId: "host",
    normalizedWorkspaceId: "workspace",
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
