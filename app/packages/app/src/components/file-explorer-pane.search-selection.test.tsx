/** @vitest-environment jsdom */
import React, { type ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FileExplorerPane } from "./file-explorer-pane";

const Passthrough = vi.hoisted(
  () =>
    ({ children }: { children?: ReactNode }) =>
      children ?? null,
);
const Nothing = vi.hoisted(() => () => null);

const explorer = vi.hoisted(() => {
  const entry = (name: string) => ({ name, path: name, kind: "file", size: 1, modifiedAt: "now" });
  const directories = new Map([
    [".", { path: ".", entries: [entry("a.ts"), entry("b.ts"), entry("c.ts")] }],
  ]);
  const session = {
    fileExplorer: new Map([
      ["workspace", { directories, isLoading: false, history: [], currentPath: "." }],
    ]),
    serverInfo: { features: {} },
  };
  return { state: { sessions: { host: session } } };
});

vi.mock("react-native", () => ({
  View: React.forwardRef(({ children }: { children?: ReactNode }, _ref) => children ?? null),
  Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  Pressable: Passthrough,
  Keyboard: { dismiss: () => {} },
  FlatList: React.forwardRef(
    (
      {
        data,
        renderItem,
      }: { data: unknown[]; renderItem(info: { item: unknown; index: number }): ReactNode },
      _ref,
    ) => (
      <>
        {data.map((item, index) => (
          // eslint-disable-next-line react/no-array-index-key
          <React.Fragment key={index}>{renderItem({ item, index })}</React.Fragment>
        ))}
      </>
    ),
  ),
}));
vi.mock("react-native-unistyles", () => ({
  StyleSheet: { create: () => ({}) },
  useUnistyles: () => ({ theme: { colors: {} } }),
  withUnistyles: () => Nothing,
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ refetch: () => {}, isFetching: false }),
}));
vi.mock("lucide-react-native", () => ({
  Check: Nothing,
  ChevronDown: Nothing,
  Eye: Nothing,
  EyeOff: Nothing,
  FilePlus: Nothing,
  Folder: Nothing,
  FolderPlus: Nothing,
  ListChecks: Nothing,
  RotateCw: Nothing,
  TextSearch: Nothing,
}));
vi.mock("@/constants/layout", () => ({ useIsCompactFormFactor: () => false }));
vi.mock("@/constants/platform", () => ({ isWeb: false }));
vi.mock("@/components/ui/text-input", () => ({ EditingTextInput: Nothing }));
vi.mock("@/components/material-file-icon", () => ({ MaterialFileIcon: Nothing }));
vi.mock("@/components/tree-primitives", () => ({
  TreeChevron: Nothing,
  TreeIndentGuides: Nothing,
  treeRowPaddingLeft: () => 0,
  workspaceTreeRowStyles: {},
  WORKSPACE_TREE_ICON_LABEL_GAP: 0,
  WORKSPACE_TREE_ICON_SIZE: 16,
  WORKSPACE_TREE_LOADING_ICON_SIZE: 16,
}));
vi.mock("@/components/ui/loading-spinner", () => ({ LoadingSpinner: Nothing }));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    testID,
  }: {
    children?: ReactNode;
    onPress?(): void;
    testID?: string;
  }) => (
    <button type="button" data-testid={testID} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/pane-content-toolbar", () => ({
  PaneContentToolbar: Passthrough,
  ToolbarControls: Passthrough,
  paneContentToolbarIconSize: () => 16,
  paneContentToolbarTrailingPadding: () => 0,
  ToolbarButton: ({ onPress, testID }: { onPress(): void; testID?: string }) => (
    <button type="button" data-testid={testID} onClick={onPress} />
  ),
}));
vi.mock("@/components/ui/overlay-scrollbar/use-overlay-flat-list-scrollbar", () => ({
  useOverlayFlatListScrollbar: () => ({ enabled: false, overlay: null }),
}));
vi.mock("@/components/ui/context-menu", () => ({
  ContextMenu: Passthrough,
  useContextMenu: () => ({ setOpen: () => {}, setAnchorRect: () => {} }),
  ContextMenuTrigger: ({
    children,
    onPress,
    testID,
  }: {
    children?: ReactNode;
    onPress(event?: unknown): void;
    testID?: string;
  }) => (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div data-testid={testID} onClick={onPress}>
      {children}
    </div>
  ),
}));
vi.mock("@/components/file-actions-menu", () => ({ FileActionsContextMenuContent: Nothing }));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: Object.assign((select: (state: unknown) => unknown) => select(explorer.state), {
    getState: () => explorer.state,
  }),
}));
vi.mock("@/stores/session-store-hooks", () => ({ useWorkspaceFields: () => null }));
vi.mock("@/stores/panel-store", () => {
  const state = {
    explorerSortOption: "name",
    explorerShowHiddenFiles: false,
    expandedPathsByWorkspace: {},
    setExplorerSortOption: () => {},
    toggleExplorerShowHiddenFiles: () => {},
    setExpandedPathsForWorkspace: () => {},
  };
  return {
    usePanelStore: Object.assign((select: (value: typeof state) => unknown) => select(state), {
      getState: () => state,
    }),
  };
});
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => null,
  useHostRuntimeConnectionStatus: () => "online",
}));
vi.mock("@/features/file-previews/local-file-import", () => ({
  useLocalFileImport: () => ({ ref: null, feedback: null }),
}));
vi.mock("@/features/workspaces/file-git-status", () => ({
  FileGitStatusBadge: Nothing,
  FileGitStatusState: Nothing,
  useFileGitStatus: () => ({
    projection: { files: new Map(), directories: new Map() },
    stale: false,
    phase: "ready",
  }),
}));
vi.mock("@/hooks/use-file-explorer-actions", () => ({
  buildWorkspaceExplorerStateKey: () => "workspace",
  useFileExplorerActions: () => ({
    requestDirectoryListing: async () => {},
    selectExplorerEntry: () => {},
  }),
}));
vi.mock("@/file-explorer/filter", () => ({
  clearFileFilter: () => {},
  FileFilterField: Nothing,
  FileFilterResults: Nothing,
  useFileFilterQuery: () => "",
  useRefreshFileFilterResults: () => async () => {},
}));
vi.mock("@/attachments/use-workspace-file-drag-source", () => ({
  useWorkspaceFileDragSource: () => null,
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: async () => false }));
vi.mock("@/contexts/toast-context", () => {
  const toastMock = { useToast: () => ({ error: () => {} }) };
  return { ...toastMock, useOptionalToast: toastMock.useToast };
});
vi.mock("@/workspace/open-in-editor/directory", () => ({
  useOpenDirectoryInEditor: () => null,
}));
vi.mock("@/workspace/file-actions", () => ({ useWorkspaceFileActions: () => ({}) }));
vi.mock("@/file-explorer/use-scroll-to-revealed-entry", () => ({
  useScrollToRevealedEntry: () => ({}),
}));
vi.mock("@/file-explorer/content-search/panel", () => ({
  FileExplorerSearch: ({ onOpenResult }: { onOpenResult(match: unknown): void }) => (
    <button
      type="button"
      data-testid="content-result"
      onClick={() => onOpenResult({ path: "src/deep.ts", line: 7, column: 3 })}
    />
  ),
}));

const onOpenFile = vi.fn();
beforeEach(() => onOpenFile.mockReset());
afterEach(cleanup);

const mount = () =>
  render(
    <FileExplorerPane
      serverId="host"
      workspaceId="workspace"
      workspaceRoot="/project"
      onOpenFile={onOpenFile}
    />,
  );

it("searches file contents and opens a result at its line", () => {
  mount();
  fireEvent.click(screen.getByTestId("files-content-search"));
  fireEvent.click(screen.getByTestId("content-result"));
  expect(onOpenFile).toHaveBeenCalledWith("src/deep.ts", {
    location: { lineStart: 7, columnStart: 3 },
  });
});

it("picks several files and opens them together in tree order", () => {
  mount();
  fireEvent.click(screen.getByTestId("files-select-toggle"));
  fireEvent.click(screen.getByTestId("file-explorer-row-2"));
  fireEvent.click(screen.getByTestId("file-explorer-row-0"));
  expect(onOpenFile).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTestId("files-open-selected"));
  expect(onOpenFile.mock.calls).toEqual([
    ["a.ts", { preview: false }],
    ["c.ts", { preview: false }],
  ]);
});
