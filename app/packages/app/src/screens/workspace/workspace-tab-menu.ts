// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { BrowserTabAudioControl } from "@/desktop/browser/audio";
import type { WorkspaceTabDescriptor } from "@/screens/workspace/workspace-tabs-types";
import { i18n } from "@/i18n/i18next";
import { chatExportMenuEntry } from "@/features/conversations/chat-export/menu-entry";
import { encodeFilePathForPathSegment, encodeWorkspaceIdForPathSegment } from "@/utils/host-routes";
import { buildDeterministicWorkspaceTabId } from "@/workspace-tabs/identity";

export type WorkspaceTabMenuSurface = "desktop" | "mobile";

export interface WorkspaceTabMenuLabels {
  copyResumeCommand: string;
  copyAgentId: string;
  copyTerminalId: string;
  rename: string;
  closeAbove: string;
  closeBelow: string;
  closeLeft: string;
  closeRight: string;
  closeOthers: string;
  reloadAgent: string;
  reloadAgentTooltip: string;
  close: string;
  closeFinishedAgents?: string;
  archiveAgent?: string;
  /** Falls back to the localized default when a caller does not supply it. */
  unloadAgent?: string;
  stopTerminal?: string;
  moveToNewWindow?: string;
  muteTab?: string;
  unmuteTab?: string;
}

export const DEFAULT_WORKSPACE_TAB_MENU_LABELS: WorkspaceTabMenuLabels = {
  copyResumeCommand: i18n.t("workspace.tabs.menu.copyResumeCommand"),
  copyAgentId: i18n.t("workspace.tabs.menu.copyAgentId"),
  copyTerminalId: i18n.t("workspace.tabs.menu.copyTerminalId"),
  rename: i18n.t("workspace.tabs.menu.rename"),
  closeAbove: i18n.t("workspace.tabs.menu.closeAbove"),
  closeBelow: i18n.t("workspace.tabs.menu.closeBelow"),
  closeLeft: i18n.t("workspace.tabs.menu.closeLeft"),
  closeRight: i18n.t("workspace.tabs.menu.closeRight"),
  closeOthers: i18n.t("workspace.tabs.menu.closeOthers"),
  reloadAgent: i18n.t("workspace.tabs.menu.reloadAgent"),
  reloadAgentTooltip: i18n.t("workspace.tabs.menu.reloadAgentTooltip"),
  close: i18n.t("workspace.tabs.menu.close"),
  closeFinishedAgents: i18n.t("workspace.tabs.menu.closeFinishedAgents"),
  archiveAgent: i18n.t("workspace.tabs.menu.archiveAgent"),
  stopTerminal: i18n.t("workspace.tabs.menu.stopTerminal"),
  moveToNewWindow: i18n.t("workspace.tabs.menu.moveToNewWindow"),
  muteTab: i18n.t("workspace.tabs.menu.muteTab"),
  unmuteTab: i18n.t("workspace.tabs.menu.unmuteTab"),
};

export type WorkspaceTabMenuEntry =
  | {
      kind: "item";
      key: string;
      label: string;
      icon?:
        | "archive"
        | "power"
        | "copy"
        | "rotate-cw"
        | "arrow-left-to-line"
        | "arrow-right-to-line"
        | "copy-x"
        | "pencil"
        | "external-link"
        | "volume-x"
        | "volume-2"
        | "x";
      hint?: string;
      tooltip?: string;
      disabled?: boolean;
      destructive?: boolean;
      testID: string;
      onSelect: () => void;
    }
  | {
      kind: "separator";
      key: string;
    }
  | {
      /** Where a file tab's reveal, open, download and copy rows go. */
      kind: "file-actions";
      key: string;
    }
  | {
      /** Where the file tab's "Open with…" row goes; it renders only for files with several panels. */
      kind: "file-panel-open-with";
      key: string;
    };

interface BuildWorkspaceTabMenuEntriesInput {
  surface: WorkspaceTabMenuSurface;
  tab: WorkspaceTabDescriptor;
  index: number;
  tabCount: number;
  menuTestIDBase: string;
  onCopyResumeCommand: (agentId: string) => Promise<void> | void;
  onCopyAgentId: (agentId: string) => Promise<void> | void;
  onCopyTerminalId: (terminalId: string) => Promise<void> | void;
  onReloadAgent: (agentId: string) => Promise<void> | void;
  onArchiveAgent?: (agentId: string) => Promise<unknown> | void;
  onUnloadAgent?: (agentId: string) => Promise<unknown> | void;
  onRenameTab: (tab: WorkspaceTabDescriptor) => void;
  onCloseTab: (tabId: string) => Promise<void> | void;
  onDetachTab?: (tabId: string) => Promise<void> | void;
  onCloseTabsBefore: (tabId: string) => Promise<void> | void;
  onCloseTabsAfter: (tabId: string) => Promise<void> | void;
  onCloseOtherTabs: (tabId: string) => Promise<void> | void;
  onCloseFinishedAgents?: () => Promise<void> | void;
  finishedAgentCount?: number;
  browserAudio?: BrowserTabAudioControl;
  labels?: WorkspaceTabMenuLabels;
}

interface BuildWorkspaceDesktopTabActionsInput {
  tab: WorkspaceTabDescriptor;
  index: number;
  tabCount: number;
  onCopyResumeCommand: (agentId: string) => Promise<void> | void;
  onCopyAgentId: (agentId: string) => Promise<void> | void;
  onCopyTerminalId: (terminalId: string) => Promise<void> | void;
  onReloadAgent: (agentId: string) => Promise<void> | void;
  onArchiveAgent?: (agentId: string) => Promise<unknown> | void;
  onUnloadAgent?: (agentId: string) => Promise<unknown> | void;
  onRenameTab: (tab: WorkspaceTabDescriptor) => void;
  onCloseTab: (tabId: string) => Promise<void> | void;
  onDetachTab?: (tabId: string) => Promise<void> | void;
  onCloseTabsToLeft: (tabId: string) => Promise<void> | void;
  onCloseTabsToRight: (tabId: string) => Promise<void> | void;
  onCloseOtherTabs: (tabId: string) => Promise<void> | void;
  onCloseFinishedAgents?: () => Promise<void> | void;
  finishedAgentCount?: number;
  browserAudio?: BrowserTabAudioControl;
  labels?: WorkspaceTabMenuLabels;
}

export interface WorkspaceDesktopTabActions {
  contextMenuTestId: string;
  menuEntries: WorkspaceTabMenuEntry[];
  closeButtonTestId: string;
}

function buildCloseBeforeLabel(
  surface: WorkspaceTabMenuSurface,
  labels: WorkspaceTabMenuLabels,
): string {
  return surface === "mobile" ? labels.closeAbove : labels.closeLeft;
}

function buildCloseAfterLabel(
  surface: WorkspaceTabMenuSurface,
  labels: WorkspaceTabMenuLabels,
): string {
  return surface === "mobile" ? labels.closeBelow : labels.closeRight;
}

function buildCloseBeforeTestIDSuffix(surface: WorkspaceTabMenuSurface): string {
  return surface === "mobile" ? "close-above" : "close-left";
}

function buildCloseAfterTestIDSuffix(surface: WorkspaceTabMenuSurface): string {
  return surface === "mobile" ? "close-below" : "close-right";
}

function getCloseButtonTestId(tab: WorkspaceTabDescriptor): string {
  if (tab.target.kind === "agent") {
    return `workspace-agent-close-${tab.target.agentId}`;
  }
  if (tab.target.kind === "terminal") {
    return `workspace-terminal-close-${tab.target.terminalId}`;
  }
  if (tab.target.kind === "script_execution") {
    return `workspace-script-execution-close-${encodeFilePathForPathSegment(tab.target.executionId)}`;
  }
  if (tab.target.kind === "draft") {
    return `workspace-draft-close-${tab.target.draftId}`;
  }
  if (tab.target.kind === "browser") {
    return `workspace-browser-close-${tab.target.browserId}`;
  }
  if (tab.target.kind === "native_preview") {
    return `workspace-native-preview-close-${tab.target.previewId}`;
  }
  if (tab.target.kind === "setup") {
    return `workspace-setup-close-${encodeWorkspaceIdForPathSegment(tab.target.workspaceId)}`;
  }
  if (tab.target.kind === "provider_subagent") {
    return `workspace-provider-subagent-close-${tab.target.subagentId}`;
  }
  if (tab.target.kind === "chat_history") {
    return `workspace-chat-history-close-${encodeFilePathForPathSegment(buildDeterministicWorkspaceTabId(tab.target))}`;
  }
  if (tab.target.kind === "commit_diff") {
    return `workspace-commit-diff-close-${encodeFilePathForPathSegment(tab.target.sha)}`;
  }
  if (tab.target.kind === "working_diff" || tab.target.kind === "changes_tree") {
    return `workspace-working-diff-close-${encodeFilePathForPathSegment(buildDeterministicWorkspaceTabId(tab.target))}`;
  }
  if (
    tab.target.kind === "files" ||
    tab.target.kind === "vscodium" ||
    tab.target.kind === "pull_request" ||
    tab.target.kind === "publish" ||
    tab.target.kind === "repository" ||
    tab.target.kind === "git_history" ||
    tab.target.kind === "workspace_attention" ||
    tab.target.kind === "remote_desktop"
  ) {
    return `workspace-${tab.target.kind}-close`;
  }
  if (tab.target.kind === "plugin") {
    return `workspace-plugin-close-${encodeFilePathForPathSegment(buildDeterministicWorkspaceTabId(tab.target))}`;
  }
  if (tab.target.kind === "new_tab") {
    return `workspace-new-tab-close-${tab.tabId}`;
  }
  return `workspace-file-close-${encodeFilePathForPathSegment(tab.target.path)}`;
}

export function buildWorkspaceTabMenuEntries(
  input: BuildWorkspaceTabMenuEntriesInput,
): WorkspaceTabMenuEntry[] {
  const {
    surface,
    tab,
    index,
    tabCount,
    menuTestIDBase,
    onCopyResumeCommand,
    onCopyAgentId,
    onCopyTerminalId,
    onReloadAgent,
    onRenameTab,
    onCloseTab,
    onDetachTab,
    onCloseTabsBefore,
    onCloseTabsAfter,
    onCloseOtherTabs,
  } = input;
  const labels = input.labels ?? DEFAULT_WORKSPACE_TAB_MENU_LABELS;
  const isFirstTab = index === 0;
  const isLastTab = index === tabCount - 1;
  const isOnlyTab = tabCount <= 1;
  const entries: WorkspaceTabMenuEntry[] = [];

  if (surface === "desktop" && tab.target.kind === "browser" && input.browserAudio) {
    const { muted, setMuted } = input.browserAudio;
    entries.push({
      kind: "item",
      key: "toggle-audio",
      label:
        (muted ? labels.unmuteTab : labels.muteTab) ??
        i18n.t(muted ? "workspace.tabs.menu.unmuteTab" : "workspace.tabs.menu.muteTab"),
      icon: muted ? "volume-2" : "volume-x",
      testID: `${menuTestIDBase}-toggle-audio`,
      onSelect: () => setMuted(!muted),
    });
    entries.push({ kind: "separator", key: "audio-separator" });
  }

  if (tab.target.kind === "agent") {
    const { agentId } = tab.target;
    entries.push({
      kind: "item",
      key: "copy-resume-command",
      label: labels.copyResumeCommand,
      icon: "copy",
      testID: `${menuTestIDBase}-copy-resume-command`,
      onSelect: () => {
        void onCopyResumeCommand(agentId);
      },
    });
    entries.push({
      kind: "item",
      key: "copy-agent-id",
      label: labels.copyAgentId,
      icon: "copy",
      hint: agentId.slice(0, 7),
      testID: `${menuTestIDBase}-copy-agent-id`,
      onSelect: () => {
        void onCopyAgentId(agentId);
      },
    });
    entries.push(chatExportMenuEntry(agentId, menuTestIDBase));
  }

  if (tab.target.kind === "terminal") {
    const { terminalId } = tab.target;
    entries.push({
      kind: "item",
      key: "copy-terminal-id",
      label: labels.copyTerminalId,
      icon: "copy",
      hint: terminalId.slice(0, 7),
      testID: `${menuTestIDBase}-copy-terminal-id`,
      onSelect: () => {
        void onCopyTerminalId(terminalId);
      },
    });
  }

  if (tab.target.kind === "file") {
    entries.push({ kind: "file-actions", key: "file-actions" });
    entries.push({ kind: "file-panel-open-with", key: "file-panel-open-with" });
    entries.push({ kind: "separator", key: "file-separator" });
  }

  if (tab.target.kind === "agent" || tab.target.kind === "terminal") {
    entries.push({
      kind: "item",
      key: "rename",
      label: labels.rename,
      icon: "pencil",
      testID: `${menuTestIDBase}-rename`,
      onSelect: () => {
        onRenameTab(tab);
      },
    });
    entries.push({
      kind: "separator",
      key: "rename-separator",
    });
  }

  if (surface === "desktop" && onDetachTab && tab.target.kind !== "native_preview") {
    entries.push({
      kind: "item",
      key: "move-to-new-window",
      label: labels.moveToNewWindow ?? DEFAULT_WORKSPACE_TAB_MENU_LABELS.moveToNewWindow ?? "",
      icon: "external-link",
      testID: `${menuTestIDBase}-move-to-new-window`,
      onSelect: () => void onDetachTab(tab.tabId),
    });
    entries.push({ kind: "separator", key: "move-to-new-window-separator" });
  }

  entries.push({
    kind: "item",
    key: "close-before",
    label: buildCloseBeforeLabel(surface, labels),
    icon: "arrow-left-to-line",
    disabled: isFirstTab,
    testID: `${menuTestIDBase}-${buildCloseBeforeTestIDSuffix(surface)}`,
    onSelect: () => {
      void onCloseTabsBefore(tab.tabId);
    },
  });
  entries.push({
    kind: "item",
    key: "close-after",
    label: buildCloseAfterLabel(surface, labels),
    icon: "arrow-right-to-line",
    disabled: isLastTab,
    testID: `${menuTestIDBase}-${buildCloseAfterTestIDSuffix(surface)}`,
    onSelect: () => {
      void onCloseTabsAfter(tab.tabId);
    },
  });
  entries.push({
    kind: "item",
    key: "close-others",
    label: labels.closeOthers,
    icon: "copy-x",
    disabled: isOnlyTab,
    testID: `${menuTestIDBase}-close-others`,
    onSelect: () => {
      void onCloseOtherTabs(tab.tabId);
    },
  });
  if (tab.target.kind === "agent") {
    if (input.onCloseFinishedAgents) {
      entries.push({
        kind: "item",
        key: "close-finished-agents",
        label: labels.closeFinishedAgents ?? i18n.t("workspace.tabs.menu.closeFinishedAgents"),
        icon: "copy-x",
        disabled: !input.finishedAgentCount,
        testID: `${menuTestIDBase}-close-finished-agents`,
        onSelect: () => {
          void input.onCloseFinishedAgents?.();
        },
      });
    }
    const { agentId } = tab.target;
    entries.push({
      kind: "item",
      key: "reload-agent",
      label: labels.reloadAgent,
      icon: "rotate-cw",
      tooltip: labels.reloadAgentTooltip,
      testID: `${menuTestIDBase}-reload-agent`,
      onSelect: () => {
        void onReloadAgent(agentId);
      },
    });
    if (input.onUnloadAgent) {
      entries.push({
        kind: "item",
        key: "unload-agent",
        label: labels.unloadAgent ?? i18n.t("idleChatUnload.action"),
        icon: "power",
        testID: `${menuTestIDBase}-unload-agent`,
        onSelect: () => {
          void input.onUnloadAgent?.(agentId);
        },
      });
    }
    if (input.onArchiveAgent) {
      entries.push({
        kind: "item",
        key: "archive-agent",
        label: labels.archiveAgent ?? i18n.t("workspace.tabs.menu.archiveAgent"),
        icon: "archive",
        testID: `${menuTestIDBase}-archive-agent`,
        onSelect: () => {
          void input.onArchiveAgent?.(agentId);
        },
      });
    }
  }
  entries.push({
    kind: "item",
    key: "close",
    // Closing a terminal also kills its process, so the label says so instead of
    // implying the tab is only hidden.
    label:
      tab.target.kind === "terminal"
        ? (labels.stopTerminal ?? i18n.t("workspace.tabs.menu.stopTerminal"))
        : labels.close,
    icon: "x",
    testID: `${menuTestIDBase}-close`,
    onSelect: () => {
      void onCloseTab(tab.tabId);
    },
  });

  return entries;
}

export function buildWorkspaceDesktopTabActions(
  input: BuildWorkspaceDesktopTabActionsInput,
): WorkspaceDesktopTabActions {
  const contextMenuTestId = `workspace-tab-context-${input.tab.tabId}`;
  return {
    contextMenuTestId,
    menuEntries: buildWorkspaceTabMenuEntries({
      surface: "desktop",
      tab: input.tab,
      index: input.index,
      tabCount: input.tabCount,
      menuTestIDBase: contextMenuTestId,
      onCopyResumeCommand: input.onCopyResumeCommand,
      onCopyAgentId: input.onCopyAgentId,
      onCopyTerminalId: input.onCopyTerminalId,
      onReloadAgent: input.onReloadAgent,
      onArchiveAgent: input.onArchiveAgent,
      onUnloadAgent: input.onUnloadAgent,
      onRenameTab: input.onRenameTab,
      onCloseTab: input.onCloseTab,
      onDetachTab: input.onDetachTab,
      onCloseTabsBefore: input.onCloseTabsToLeft,
      onCloseTabsAfter: input.onCloseTabsToRight,
      onCloseOtherTabs: input.onCloseOtherTabs,
      onCloseFinishedAgents: input.onCloseFinishedAgents,
      finishedAgentCount: input.finishedAgentCount,
      browserAudio: input.browserAudio,
      labels: input.labels,
    }),
    closeButtonTestId: getCloseButtonTestId(input.tab),
  };
}
