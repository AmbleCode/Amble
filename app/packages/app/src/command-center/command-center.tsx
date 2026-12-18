// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useOverlayRegistration, type KeyboardInputEvent } from "@/keyboard";
import { Modal } from "@/components/ui/modal";
import equal from "fast-deep-equal";
import { recordRenderProfileReasons } from "@/utils/render-profiler";
import {
  FlatList,
  Pressable,
  Text,
  View,
  type LayoutChangeEvent,
  type ListRenderItemInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type PressableStateCallbackType,
} from "react-native";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import { Archive, ArchiveRestore, Check, ChevronDown, ChevronRight } from "lucide-react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { BottomSheetFlatList, type BottomSheetFlatListMethods } from "@gorhom/bottom-sheet";
import { resolveAgentLabel } from "@/agent-presentation";
import {
  openArchivedWorkspace,
  toArchiveErrorMessage,
  unarchiveWorkspace,
  useHoldArchivedWorkspaceHeads,
  useWorkspaceUnarchiving,
  type ArchivedWorkspace,
  type ArchivedWorkspaceHit,
} from "@/archived-workspaces";
import {
  openArchivedAgent,
  useHoldArchivedAgentHead,
  type ArchivedAgent,
  type WorkspaceRef,
} from "@/archived-agents";
import { Button } from "@/components/ui/button";
import { SkeletonPulse, useSkeletonPulse } from "@/components/ui/skeleton";
import { useOptionalToast } from "@/contexts/toast-api-context";
import { useShortcutKeys } from "@/hooks/use-shortcut-keys";
import { useUnarchiveAgent } from "@/hooks/use-unarchive-agent";
import type { PlacedRow } from "@/search";
import { StatusIcon } from "@/components/status-icon";
import { useWorkspaceStatus } from "@/workspace-status";
import type { SurfaceBackdrop } from "@/styles/surface-backdrop";
import type { Theme } from "@/styles/theme";
import { HighlightedText, type HighlightedTextProps } from "@/components/ui/highlighted-text";
import { findHighlightRanges } from "@/components/ui/highlighted-text-segments";
import { MaterialFileIcon } from "@/components/material-file-icon";
import { useProviderIcon } from "@/components/provider-icons";
import { ProjectIconView, projectIconRadius } from "@/components/project-icon-view";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import {
  EditingTextInput as TextInput,
  type EditingTextInputHandle,
} from "@/components/ui/text-input";
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control";
import { Shortcut } from "@/components/ui/shortcut";
import {
  IsolatedBottomSheetModal,
  useIsolatedBottomSheetVisibility,
} from "@/components/ui/isolated-bottom-sheet-modal";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isNative, isWeb } from "@/constants/platform";
import { usesCompactBottomSheet } from "@/constants/presentation";
import { useAggregatedAgents, type AggregatedAgent } from "@/hooks/use-aggregated-agents";
import { useProjects } from "@/hooks/use-projects";
import { useTimeAgo } from "@/hooks/use-time-ago";
import { createProjectIconTarget } from "@/projects/icon-target";
import { useProjectIcons } from "@/projects/icons";
import { OverlayLayerProvider, useGlobalOverlayLayer } from "@/lib/overlay-root";
import { useHostRuntimeConnectionStatuses, useHosts } from "@/runtime/host-runtime";
import { useHydratedWorkspaceServerIds } from "@/stores/session-store-hooks";
import { useKeyboardShortcutsStore } from "@/stores/keyboard-shortcuts-store";
import { useSidebarViewStore } from "@/stores/sidebar-view-store";
import {
  navigateToWorkspace,
  useActiveWorkspaceSelection,
} from "@/stores/navigation-active-workspace-store";
import { useKeyboardActionDispatcher } from "@/keyboard/keyboard-action-dispatcher-context";
import {
  clearCommandCenterFocusRestoreElement,
  takeCommandCenterFocusRestoreElement,
} from "@/utils/command-center-focus-restore";
import { focusWithRetries } from "@/utils/web-focus";
import { navigateToAgent } from "@/utils/navigate-to-agent";
import { projectIconPlaceholderLabelFromDisplayName } from "@/utils/project-display-name";
import { getProjectSummaryForHostProject } from "@/utils/projects";
import {
  COMMAND_CENTER_LINE_HEIGHT,
  COMMAND_CENTER_LIST_METRICS,
  COMMAND_CENTER_SECTION_GAP,
  type CommandCenterListMetrics,
} from "./list-metrics";
import { useCommandCenterContributions } from "./provider";
import { createWorkspaceRanker } from "./workspace-search";
import {
  joinSubtitleParts,
  projectCommandCenterRows,
  type CommandCenterArchivedAgentResult,
  type CommandCenterFileResult,
  type CommandCenterListRow,
  type CommandCenterResult,
  type CommandCenterWorkspaceAgent,
  type CommandCenterWorkspaceResult,
} from "./results";
import {
  buildCommandCenterSections,
  listsEveryArchivedAgent,
  type CommandCenterSectionsInput,
} from "./sections";
import { getCommandCenterIcon } from "./icon";
import { useCommandCenterArchiveSearch, type CommandCenterArchiveSearch } from "./search";
import {
  availableCommandCenterTabs,
  resolveCommandCenterTab,
  rotateCommandCenterTab,
  type CommandCenterTab,
} from "./tabs";
import { createCommandCenterInteraction, type CommandCenterInteraction } from "./interaction";
import { useWorkspaceFileSearch } from "./workspace-file-search";

const ThemedBottomSheetTextInput = withUnistyles(TextInput, (theme) => ({
  placeholderTextColor: theme.colors.foregroundMuted,
}));
const ThemedTextInput = withUnistyles(TextInput, (theme) => ({
  placeholderTextColor: theme.colors.foregroundMuted,
}));
const ThemedCheck = withUnistyles(Check, (theme) => ({ color: theme.colors.foreground }));
const ThemedChevronRight = withUnistyles(ChevronRight, (theme) => ({
  color: theme.colors.foregroundMuted,
}));
const ThemedLoadingSpinner = withUnistyles(LoadingSpinner, (theme) => ({
  color: theme.colors.foregroundMuted,
}));
const COMMAND_CENTER_SNAP_POINTS = ["60%", "90%"];
const KEYBOARD_SHOULD_PERSIST_TAPS = "always" as const;

function createWorkspaceResultAction(serverId: string, workspaceId: string) {
  return () => {
    clearCommandCenterFocusRestoreElement();
    navigateToWorkspace({ serverId, workspaceId });
  };
}

function createAgentResultAction(serverId: string) {
  return (agentId: string) => {
    clearCommandCenterFocusRestoreElement();
    navigateToAgent({ serverId, agentId });
  };
}

const NO_WORKSPACE_AGENTS: readonly CommandCenterWorkspaceAgent[] = [];

/** Each workspace's titled agents, most recent first, keyed `serverId:workspaceId`. */
function groupWorkspaceAgents(
  agents: readonly AggregatedAgent[],
): Map<string, CommandCenterWorkspaceAgent[]> {
  const byWorkspace = new Map<string, CommandCenterWorkspaceAgent[]>();
  const newestFirst = [...agents].sort(
    (left, right) => right.lastActivityAt.getTime() - left.lastActivityAt.getTime(),
  );
  for (const agent of newestFirst) {
    const title = resolveAgentLabel(agent.title);
    if (!agent.workspaceId || !title) continue;
    const key = `${agent.serverId}:${agent.workspaceId}`;
    const list = byWorkspace.get(key) ?? [];
    list.push({ id: agent.id, title, provider: agent.provider });
    byWorkspace.set(key, list);
  }
  return byWorkspace;
}

function titledAgents(
  agents: readonly { id: string; title: string | null; provider: string }[],
): CommandCenterWorkspaceAgent[] {
  return agents.flatMap((agent) => {
    const title = resolveAgentLabel(agent.title);
    return title ? [{ id: agent.id, title, provider: agent.provider }] : [];
  });
}

interface WorkspaceRows {
  active: CommandCenterWorkspaceResult[];
  /** The row for an archived workspace a search found. The same hit gives the same row. */
  archivedResult(hit: ArchivedWorkspaceHit): CommandCenterWorkspaceResult;
  /** The workspace list has not loaded yet, so rows are still arriving. */
  loading: boolean;
}

function archivedWorkspaceResult(input: {
  hit: ArchivedWorkspaceHit;
  hostLabels: ReadonlyMap<string, string>;
  projects: ReturnType<typeof useProjects>["projects"];
  iconDataByProjectViewKey: ReadonlyMap<string, string | null>;
  showHost: boolean;
}): CommandCenterWorkspaceResult {
  const { workspace, matchedAgent } = input.hit;
  const project = workspace.projectKey
    ? getProjectSummaryForHostProject(input.projects, workspace.serverId, workspace.projectKey)
    : undefined;
  const projectName = project?.projectName ?? workspace.projectName ?? workspace.name;
  const openAgent = (agentId?: string) => {
    clearCommandCenterFocusRestoreElement();
    openArchivedWorkspace(workspace, agentId);
  };
  const matched = matchedAgent ? (titledAgents([matchedAgent])[0] ?? null) : null;
  return {
    kind: "workspace",
    id: `workspace:${workspace.key}`,
    title: workspace.name,
    subtitle: joinSubtitleParts([
      input.showHost ? (input.hostLabels.get(workspace.serverId) ?? workspace.serverId) : null,
      projectName,
      workspace.branch,
    ]),
    serverId: workspace.serverId,
    workspaceId: workspace.workspaceId,
    project: {
      viewKey: project?.viewKey ?? `archived:${workspace.key}`,
      name: projectName,
      iconDataUri: project ? (input.iconDataByProjectViewKey.get(project.viewKey) ?? null) : null,
    },
    changeRequestNumber: null,
    activityAt: workspace.archivedAt,
    agents: titledAgents(workspace.agents),
    matchedAgent: matched,
    archived: true,
    background: false,
    run: () => openAgent(matched?.id),
    openAgent,
    unarchive: () => unarchiveWorkspace(workspace),
  };
}

/**
 * Build every workspace row. Deliberately not keyed on `query`: none of this work depends on
 * what was typed. Ordering belongs to the workspace ranker, which ranks on every keystroke.
 */
function useWorkspaceRows(open: boolean): WorkspaceRows {
  const previousRows = useRef(new Map<string, CommandCenterWorkspaceResult>());
  const { agents, isInitialLoad: agentsLoading } = useAggregatedAgents({ demand: open });
  const { projects, isLoading: projectsLoading } = useProjects({ enabled: open });
  const hosts = useHosts();
  const workspacesArriving = useWorkspacesArriving(open, hosts);
  const showHost = hosts.length > 1;
  const iconTargets = useMemo(
    () =>
      open
        ? projects.flatMap((project) =>
            project.hosts.flatMap((host) => {
              const target = createProjectIconTarget({
                projectViewKey: project.viewKey,
                placement: { ...host, iconWorkingDir: host.repoRoot },
              });
              return target ? [target] : [];
            }),
          )
        : [],
    [open, projects],
  );
  const iconDataByProjectViewKey = useProjectIcons({ projects: iconTargets });

  const active = useMemo(() => {
    if (!open) {
      previousRows.current.clear();
      return [];
    }
    // Workspace IDs identify immutable navigation targets. Reuse their callbacks and unchanged
    // row data so a directory update does not invalidate every mounted ResultRow.
    const nextRows = new Map<string, CommandCenterWorkspaceResult>();
    const preserve = (row: CommandCenterWorkspaceResult): CommandCenterWorkspaceResult => {
      const previous = previousRows.current.get(row.id);
      if (previous) {
        row.run = previous.run;
        row.openAgent = previous.openAgent;
      }
      const stable = previous && equal(previous, row) ? previous : row;
      nextRows.set(row.id, stable);
      return stable;
    };
    const agentsByWorkspace = groupWorkspaceAgents(agents);
    const rows: CommandCenterWorkspaceResult[] = [];
    for (const project of projects) {
      const workspaceProject = {
        viewKey: project.viewKey,
        name: project.projectName,
        iconDataUri: iconDataByProjectViewKey.get(project.viewKey) ?? null,
      };
      for (const host of project.hosts) {
        for (const workspace of host.workspaces) {
          if (workspace.archivingAt) continue;
          const key = `${host.serverId}:${workspace.id}`;
          rows.push(
            preserve({
              kind: "workspace",
              id: `workspace:${key}`,
              title: workspace.title ?? workspace.name,
              subtitle: joinSubtitleParts([
                showHost ? host.serverName : null,
                project.projectName,
                workspace.currentBranch,
              ]),
              serverId: host.serverId,
              workspaceId: workspace.id,
              project: workspaceProject,
              changeRequestNumber: workspace.changeRequestNumber,
              activityAt: workspace.statusEnteredAt,
              agents: agentsByWorkspace.get(key) ?? NO_WORKSPACE_AGENTS,
              matchedAgent: null,
              archived: false,
              background: workspace.background,
              run: createWorkspaceResultAction(host.serverId, workspace.id),
              openAgent: createAgentResultAction(host.serverId),
            }),
          );
        }
      }
    }
    previousRows.current = nextRows;
    return rows;
  }, [agents, iconDataByProjectViewKey, open, projects, showHost]);

  const archivedResult = useMemo(() => {
    const hostLabels = new Map(hosts.map((host) => [host.serverId, host.label]));
    const rows = new WeakMap<ArchivedWorkspaceHit, CommandCenterWorkspaceResult>();
    return (hit: ArchivedWorkspaceHit) => {
      let row = rows.get(hit);
      if (!row) {
        row = archivedWorkspaceResult({
          hit,
          hostLabels,
          projects,
          iconDataByProjectViewKey,
          showHost,
        });
        rows.set(hit, row);
      }
      return row;
    };
  }, [hosts, iconDataByProjectViewKey, projects, showHost]);

  return {
    active,
    archivedResult,
    // Opening a workspace route loads that workspace before the rest of the directory, so rows
    // are no sign that the list is complete.
    loading: agentsLoading || projectsLoading || workspacesArriving,
  };
}

/**
 * An online host's workspaces have not arrived yet. Its agent directory reports ready before
 * the workspace snapshot lands, so until then the workspace rows are incomplete.
 */
function useWorkspacesArriving(open: boolean, hosts: readonly { serverId: string }[]): boolean {
  const serverIds = useMemo(() => (open ? hosts.map((host) => host.serverId) : []), [hosts, open]);
  const connectionStatuses = useHostRuntimeConnectionStatuses(serverIds);
  const hydratedServerIds = useHydratedWorkspaceServerIds(serverIds);
  return serverIds.some(
    (serverId) =>
      connectionStatuses.get(serverId) === "online" && !hydratedServerIds.includes(serverId),
  );
}

interface CommandCenterState {
  open: boolean;
  /** The tabs on offer, in the order Tab walks them. */
  tabs: readonly CommandCenterTab[];
  tab: CommandCenterTab;
  selectTab(tab: CommandCenterTab): void;
  query: string;
  setQuery(query: string): void;
  activeId: string | null;
  rows: readonly CommandCenterListRow[];
  offsets: readonly number[];
  inputRef: React.RefObject<EditingTextInputHandle | null>;
  /** A search the host has not answered yet: files, or the archive. */
  remoteSearchLoading: boolean;
  remoteSearchLoadingLabel: string;
  /** Under the rows while a typed archive search is still running. */
  remoteSearchFooterText: string | null;
  searchError: string | null;
  searchPending: boolean;
  /** True while the Archived tab has nothing to show yet. */
  showArchivedSkeleton: boolean;
  /** What an empty list says. */
  emptyText: string;
  /** Asks for the next page when the list reaches its end. */
  loadMore(): void;
  close(): void;
  select(result: CommandCenterResult): void;
  key(event: { key: string; shiftKey?: boolean }): boolean;
}

/** The row for one of the open workspace's archived agents. */
function archivedAgentResult(
  agent: ArchivedAgent,
  fallbackTitle: string,
): CommandCenterArchivedAgentResult {
  return {
    kind: "archived-agent",
    id: `archived-agent:${agent.serverId}:${agent.id}`,
    serverId: agent.serverId,
    workspaceId: agent.workspaceId,
    agentId: agent.id,
    provider: agent.provider,
    title: agent.title || fallbackTitle,
    activityAt: agent.archivedAt,
    run: () => {
      clearCommandCenterFocusRestoreElement();
      openArchivedAgent(agent);
    },
  };
}

/**
 * Archived with nothing typed lists the archive rather than searching it, and lands whole: its
 * skeleton holds until every list has answered once, then the whole list paints at once. A list
 * asked again because a host came online stays on screen.
 */
function isArchivedListLanding(
  search: CommandCenterArchiveSearch,
  archivedTab: boolean,
  query: string,
): boolean {
  return archivedTab && !query.trim() && search.asked && !search.snapshot.landed;
}

const NO_ARCHIVED_ROWS: readonly PlacedRow<CommandCenterResult>[] = [];

/** The archived rows the search placed, as Command Center results. */
function useArchivedRows(input: {
  archive: CommandCenterArchiveSearch;
  archivedTab: boolean;
  query: string;
  workspaceResult(hit: ArchivedWorkspaceHit): CommandCenterWorkspaceResult;
}): readonly PlacedRow<CommandCenterResult>[] {
  const { t } = useTranslation();
  const { archive, archivedTab, query, workspaceResult } = input;
  const fallbackTitle = t("agentList.fallbackTitle");
  const agentResult = useMemo(() => {
    const results = new WeakMap<ArchivedAgent, CommandCenterArchivedAgentResult>();
    return (agent: ArchivedAgent) => {
      let result = results.get(agent);
      if (!result) {
        result = archivedAgentResult(agent, fallbackTitle);
        results.set(agent, result);
      }
      return result;
    };
  }, [fallbackTitle]);
  const landing = isArchivedListLanding(archive, archivedTab, query);
  return useMemo(() => {
    if (!archive.asked || landing) return NO_ARCHIVED_ROWS;
    return archive.snapshot.rows.map<PlacedRow<CommandCenterResult>>((row) => ({
      ...row,
      value:
        row.value.kind === "archived-workspace"
          ? workspaceResult(row.value)
          : agentResult(row.value),
    }));
  }, [agentResult, archive, landing, workspaceResult]);
}

/** The held archived preview as workspace rows. A workspace keeps its row while it is held. */
function useArchivedPreviewRows(
  preview: readonly ArchivedWorkspace[],
  workspaceResult: (hit: ArchivedWorkspaceHit) => CommandCenterWorkspaceResult,
): readonly CommandCenterWorkspaceResult[] {
  const [hits] = useState(() => new WeakMap<ArchivedWorkspace, ArchivedWorkspaceHit>());
  return useMemo(
    () =>
      preview.map((workspace) => {
        let hit = hits.get(workspace);
        if (!hit) {
          hit = { kind: "archived-workspace", workspace, matchedAgent: null };
          hits.set(workspace, hit);
        }
        return workspaceResult(hit);
      }),
    [hits, preview, workspaceResult],
  );
}

const SHOW_ALL_ARCHIVED_ICON = getCommandCenterIcon(Archive);
const SHOW_ALL_ARCHIVED_AGENTS_ICON = getCommandCenterIcon(ChevronDown);

function useShowAllRows(): CommandCenterSectionsInput["showAll"] {
  const { t } = useTranslation();
  const archivedKeys = useShortcutKeys("show-archived") ?? undefined;
  return useMemo(
    () => ({
      archived: {
        kind: "show-all",
        id: "show-all-archived",
        title: t("shell.commandCenter.showAllArchived"),
        icon: SHOW_ALL_ARCHIVED_ICON,
        shortcutKeys: archivedKeys,
        testId: "command-center-show-all-archived",
        run: () => useKeyboardShortcutsStore.getState().showCommandCenterTab("archived"),
      },
      archivedAgents: {
        kind: "show-all",
        id: "show-all-archived-agents",
        title: t("shell.commandCenter.showAllArchivedAgents"),
        icon: SHOW_ALL_ARCHIVED_AGENTS_ICON,
        testId: "command-center-show-all-archived-agents",
        run: () => useKeyboardShortcutsStore.getState().expandCommandCenterArchivedAgents(),
      },
    }),
    [archivedKeys, t],
  );
}

function workspaceRef(
  selection: { serverId: string; workspaceId: string } | null,
): WorkspaceRef | null {
  return selection ? { serverId: selection.serverId, workspaceId: selection.workspaceId } : null;
}

/** The search field's loading row, the footer note and the empty list's text. */
function searchStatusText(input: {
  t: ReturnType<typeof useTranslation>["t"];
  fileSearchLoading: boolean;
  archivePending: boolean;
  showArchivedSkeleton: boolean;
  hasQuery: boolean;
  isArchivedTab: boolean;
}) {
  const { t } = input;
  const searchingArchived = input.archivePending && !input.showArchivedSkeleton;
  return {
    remoteSearchLoading: input.fileSearchLoading || searchingArchived,
    remoteSearchLoadingLabel: input.fileSearchLoading
      ? t("shell.commandCenter.searchingFiles")
      : t("shell.commandCenter.searchingArchived"),
    remoteSearchFooterText:
      input.archivePending && input.hasQuery ? t("shell.commandCenter.searchingArchived") : null,
    emptyText:
      input.isArchivedTab && !input.hasQuery
        ? t("shell.commandCenter.noArchivedWorkspaces")
        : t("shell.commandCenter.noMatches"),
  };
}

function useCommandCenterState(
  listMetrics: CommandCenterListMetrics,
  interaction: CommandCenterInteraction,
): CommandCenterState {
  const keyboardActionDispatcher = useKeyboardActionDispatcher();
  const { t } = useTranslation();
  const open = useKeyboardShortcutsStore((state) => state.commandCenterOpen);
  const requestedTab = useKeyboardShortcutsStore((state) => state.commandCenterTab);
  const setOpen = useKeyboardShortcutsStore((state) => state.setCommandCenterOpen);
  const setTab = useKeyboardShortcutsStore((state) => state.setCommandCenterTab);
  const snapshot = useCommandCenterContributions();
  const inputRef = useRef<EditingTextInputHandle>(null);
  const previousOpenRef = useRef(open);
  const { query, activeId } = useSyncExternalStore(interaction.subscribe, interaction.getSnapshot);
  const activeWorkspace = useActiveWorkspaceSelection();
  const hasWorkspace = activeWorkspace !== null;
  const tabs = useMemo(() => availableCommandCenterTabs({ hasWorkspace }), [hasWorkspace]);
  const tab = resolveCommandCenterTab(requestedTab, tabs);
  const showBackground = useSidebarViewStore((state) => state.showBackground);
  const listsWorkspaces = tab === "all" || tab === "workspaces";
  const archivedAgentsExpanded = useKeyboardShortcutsStore(
    (state) => state.commandCenterArchivedAgentsExpanded,
  );
  const isArchivedTab = tab === "archived";
  const openWorkspace = useMemo(() => workspaceRef(activeWorkspace), [activeWorkspace]);
  const { search: archive, loadMore: loadMoreArchived } = useCommandCenterArchiveSearch({
    open,
    interaction,
    workspace: openWorkspace,
    showBackground,
  });
  // Archived agents cut to the latest few page no further: the list end pages workspaces.
  const pagesArchivedAgents =
    !isArchivedTab || listsEveryArchivedAgent({ query, archivedAgentsExpanded });
  const loadMore = useCallback(
    () => loadMoreArchived({ archivedAgents: pagesArchivedAgents }),
    [loadMoreArchived, pagesArchivedAgents],
  );
  // Keeps every host's archived workspaces and the open workspace's archived agents in memory,
  // so a search matches them on the keystroke and Archived opens on them without asking.
  useHoldArchivedWorkspaceHeads();
  useHoldArchivedAgentHead(openWorkspace);
  const workspaceRows = useWorkspaceRows(open);
  const [rankWorkspaces] = useState(createWorkspaceRanker);
  const currentWorkspaceId = activeWorkspace
    ? `workspace:${activeWorkspace.serverId}:${activeWorkspace.workspaceId}`
    : null;
  const {
    entries: fileSearchEntries,
    loading: fileSearchLoading,
    error: fileSearchError,
    openFile,
  } = useWorkspaceFileSearch({
    enabled:
      open &&
      tabs.includes("files") &&
      (tab === "files" || (tab === "all" && Boolean(query.trim()))),
    query,
  });
  const files = useMemo(
    () =>
      fileSearchEntries.map<CommandCenterFileResult>((entry) => ({
        kind: "file",
        id: `file:${entry.path}`,
        filePath: entry.path,
        title: entry.name,
        subtitle: entry.directory,
        run: () => openFile(entry.path),
      })),
    [fileSearchEntries, openFile],
  );
  const archivedPreview = useArchivedPreviewRows(archive.preview, workspaceRows.archivedResult);
  const showAll = useShowAllRows();
  const archivedRows = useArchivedRows({
    archive,
    archivedTab: isArchivedTab,
    query,
    workspaceResult: workspaceRows.archivedResult,
  });
  const sections = useMemo(
    () =>
      open
        ? buildCommandCenterSections({
            tab,
            query,
            rankWorkspaces,
            workspaces: workspaceRows.active,
            archived: archivedRows,
            archivedPreview,
            archivedAgentsExpanded,
            showAll,
            showBackground,
            currentWorkspaceId,
            contributions: snapshot.contributions,
            files,
            titles: {
              recentWorkspaces: t("shell.commandCenter.recentWorkspaces"),
              workspaces: t("shell.commandCenter.workspaces"),
              archived: t("sidebar.archived.title"),
              archivedAgents: t("archivedAgents.title"),
              archivedWorkspaces: t("shell.commandCenter.archivedWorkspaces"),
              moreArchivedAgents: t("shell.commandCenter.moreArchivedAgents"),
              moreArchivedWorkspaces: t("shell.commandCenter.moreArchivedWorkspaces"),
              recentlyArchived: t("shell.commandCenter.recentlyArchived"),
              files: t("shell.commandCenter.files"),
            },
          })
        : [],
    [
      archivedAgentsExpanded,
      archivedPreview,
      archivedRows,
      showAll,
      currentWorkspaceId,
      files,
      open,
      query,
      rankWorkspaces,
      showBackground,
      snapshot.contributions,
      t,
      tab,
      workspaceRows,
    ],
  );
  const projection = useMemo(
    () => projectCommandCenterRows(sections, listMetrics),
    [listMetrics, sections],
  );
  const archivePending = archive.asked && archive.snapshot.pending;
  const loading = fileSearchLoading || archivePending || (listsWorkspaces && workspaceRows.loading);
  const searchError =
    (archive.asked ? archive.snapshot.errors[0]?.message : undefined) ?? fileSearchError;
  const showArchivedSkeleton = isArchivedListLanding(archive, isArchivedTab, query) && !searchError;
  useLayoutEffect(() => {
    interaction.update({ open, tab, query, projection, loading });
  }, [interaction, open, tab, query, projection, loading]);

  const close = useCallback(() => setOpen(false), [setOpen]);
  const select = useCallback(
    (result: CommandCenterResult) => {
      // Rows that show more of the list keep Command Center open.
      if (result.kind !== "show-all") setOpen(false);
      void result.run();
    },
    [setOpen],
  );
  const selectTab = useCallback(
    (next: CommandCenterTab) => {
      setTab(next);
      // A tab click must not take typing away from the search field.
      inputRef.current?.focus();
    },
    [setTab],
  );
  const key = useCallback(
    (event: { key: string; shiftKey?: boolean }): boolean => {
      if (!open) return false;
      const pressed = event.key;
      const results = projection.selectableResults;
      if (pressed === "Escape") {
        close();
        return true;
      }
      if (pressed === "Tab") {
        setTab(rotateCommandCenterTab(tab, event.shiftKey ? "previous" : "next", tabs));
        return true;
      }
      if (pressed === "Backspace" && !query.trim() && tab !== "all") {
        setTab("all");
        return true;
      }
      if (pressed === "Enter") {
        const selected = results.find((result) => result.id === activeId);
        if (!selected) return false;
        select(selected);
        return true;
      }
      if (pressed !== "ArrowDown" && pressed !== "ArrowUp") return false;
      return interaction.move(pressed === "ArrowDown" ? "next" : "previous");
    },
    [
      close,
      open,
      projection.selectableResults,
      query,
      activeId,
      tab,
      tabs,
      select,
      setTab,
      interaction,
    ],
  );

  useEffect(() => {
    const wasOpen = previousOpenRef.current;
    previousOpenRef.current = open;
    if (open) {
      const timer = setTimeout(() => inputRef.current?.focus(), 0);
      return () => clearTimeout(timer);
    }
    if (!wasOpen) return;
    const element = takeCommandCenterFocusRestoreElement();
    if (!element) return;
    const cancel = focusWithRetries({
      focus: () => element.focus(),
      isFocused: () => typeof document !== "undefined" && document.activeElement === element,
      onTimeout: () =>
        keyboardActionDispatcher.dispatch({ id: "message-input.focus", scope: "message-input" }),
    });
    return cancel;
  }, [keyboardActionDispatcher, open]);

  return {
    open,
    tabs,
    tab,
    selectTab,
    query,
    setQuery: interaction.setQuery,
    activeId,
    rows: projection.rows,
    offsets: projection.offsets,
    inputRef,
    ...searchStatusText({
      t,
      fileSearchLoading,
      archivePending,
      showArchivedSkeleton,
      hasQuery: Boolean(query.trim()),
      isArchivedTab,
    }),
    searchError,
    searchPending: loading,
    showArchivedSkeleton,
    loadMore,
    close,
    select,
    key,
  };
}

interface ResultRowProps {
  result: CommandCenterResult;
  height: number;
  query: string;
  active: boolean;
  onSelect(result: CommandCenterResult): void;
}

const ResultRow = memo(function ResultRow(props: ResultRowProps) {
  const { result } = props;
  recordRenderProfileReasons(`CommandCenterResultRow:${result.id}`, ["render"]);
  if (result.kind === "workspace" && result.unarchive) {
    return <ArchivedWorkspaceResultRow {...props} result={result} unarchive={result.unarchive} />;
  }
  if (result.kind === "archived-agent") {
    return <ArchivedAgentResultRow {...props} result={result} />;
  }
  return <PlainResultRow {...props} />;
});

function resultTestID(result: CommandCenterResult): string | undefined {
  if (result.kind === "show-all") return result.testId;
  if (result.kind === "file") return `command-center-file-row-${result.filePath}`;
  if (result.kind === "contribution" && result.contribution.presentation.kind === "choice") {
    return result.contribution.presentation.testId;
  }
  return undefined;
}

function PlainResultRow({ result, height, query, active, onSelect }: ResultRowProps) {
  const press = useCallback(() => onSelect(result), [onSelect, result]);
  const choice =
    result.kind === "contribution" && result.contribution.presentation.kind === "choice"
      ? result.contribution.presentation
      : null;
  const accessibilityLabel =
    result.kind === "file"
      ? [result.title, result.subtitle].filter(Boolean).join(" ")
      : choice?.path.join(" › ");
  const accessibilityState = useMemo(
    () => (isNative && choice ? { selected: choice.selected } : undefined),
    [choice],
  );
  const style = useCallback(
    ({ hovered, pressed }: PressableStateCallbackType & { hovered?: boolean }) => [
      styles.row,
      { height },
      (Boolean(hovered) || pressed || active) && styles.activeRow,
    ],
    [active, height],
  );
  return (
    <Pressable
      style={style}
      onPress={press}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
      aria-pressed={isWeb ? choice?.selected : undefined}
      testID={resultTestID(result)}
    >
      {(state) => (
        <ResultContent
          result={result}
          query={query}
          backdrop={
            active ||
            state.pressed ||
            Boolean((state as PressableStateCallbackType & { hovered?: boolean }).hovered)
              ? "surface1"
              : "surface0"
          }
        />
      )}
    </Pressable>
  );
}

interface ArchivedRowFrameProps {
  result: CommandCenterResult;
  height: number;
  active: boolean;
  accessibilityLabel: string;
  rowTestID: string;
  unarchiveLabel: string;
  unarchiveTestID: string;
  unarchiveTitle: string;
  unarchiving: boolean;
  onUnarchive(): void;
  onSelect(result: CommandCenterResult): void;
  children: ReactNode;
}

/**
 * A row that opens on press and holds an Unarchive button. The press target lies under the
 * content rather than around it, so the button is its sibling and a press on it opens nothing.
 */
function ArchivedRowFrame({
  result,
  height,
  active,
  accessibilityLabel,
  rowTestID,
  unarchiveLabel,
  unarchiveTitle,
  unarchiveTestID,
  unarchiving,
  onUnarchive,
  onSelect,
  children,
}: ArchivedRowFrameProps) {
  const press = useCallback(() => onSelect(result), [onSelect, result]);
  const [hovered, setHovered] = useState(false);
  const enter = useCallback(() => setHovered(true), []);
  const leave = useCallback(() => setHovered(false), []);
  const rowStyle = useMemo(
    () => [styles.row, styles.archivedRow, { height }, (active || hovered) && styles.activeRow],
    [active, height, hovered],
  );
  return (
    <View style={rowStyle} onPointerEnter={enter} onPointerLeave={leave}>
      <Pressable
        style={styles.archivedPressTarget}
        onPress={press}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        testID={rowTestID}
      />
      <View style={styles.archivedContent}>{children}</View>
      <Button
        variant="outline"
        size="sm"
        leftIcon={ArchiveRestore}
        loading={unarchiving}
        onPress={onUnarchive}
        accessibilityLabel={`${unarchiveLabel} ${unarchiveTitle}`}
        testID={unarchiveTestID}
      >
        {unarchiveLabel}
      </Button>
    </View>
  );
}

function ArchivedWorkspaceResultRow({
  result,
  unarchive,
  height,
  query,
  active,
  onSelect,
}: Omit<ResultRowProps, "result"> & {
  result: CommandCenterWorkspaceResult;
  unarchive: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const toast = useOptionalToast();
  const key = result.id.slice("workspace:".length);
  const unarchiving = useWorkspaceUnarchiving(key);
  const handleUnarchive = useCallback(() => {
    void unarchive().catch((error: unknown) => {
      toast?.error(toArchiveErrorMessage(error));
    });
  }, [toast, unarchive]);
  return (
    <ArchivedRowFrame
      result={result}
      height={height}
      active={active}
      accessibilityLabel={[result.title, result.subtitle, result.matchedAgent?.title]
        .filter(Boolean)
        .join(" ")}
      rowTestID={`command-center-workspace-${key}`}
      unarchiveLabel={t("sidebar.archived.unarchive")}
      unarchiveTitle={result.title}
      unarchiveTestID={`command-center-unarchive-${key}`}
      unarchiving={unarchiving}
      onUnarchive={handleUnarchive}
      onSelect={onSelect}
    >
      <WorkspaceResultMain result={result} query={query} backdrop="surface0" />
    </ArchivedRowFrame>
  );
}

function ArchivedAgentResultRow({
  result,
  height,
  query,
  active,
  onSelect,
}: Omit<ResultRowProps, "result"> & { result: CommandCenterArchivedAgentResult }) {
  const { t } = useTranslation();
  const toast = useOptionalToast();
  const { unarchive, isUnarchiving } = useUnarchiveAgent({
    serverId: result.serverId,
    agentId: result.agentId,
  });
  const handleUnarchive = useCallback(() => {
    void unarchive({
      onRefreshed: (refreshed) => {
        if (refreshed.historyDiverged) {
          toast?.show(t("workspace.tabs.toasts.reloadedAgentHistoryDiverged"));
        }
      },
    }).catch((error: unknown) => {
      toast?.error(toArchiveErrorMessage(error));
    });
  }, [t, toast, unarchive]);
  return (
    <ArchivedRowFrame
      result={result}
      height={height}
      active={active}
      accessibilityLabel={result.title}
      rowTestID={`command-center-archived-agent-${result.agentId}`}
      unarchiveLabel={t("agentPanel.archived.unarchive")}
      unarchiveTitle={result.title}
      unarchiveTestID={`command-center-unarchive-agent-${result.agentId}`}
      unarchiving={isUnarchiving}
      onUnarchive={handleUnarchive}
      onSelect={onSelect}
    >
      <ArchivedAgentMain result={result} query={query} />
    </ArchivedRowFrame>
  );
}

function ArchivedAgentMain({
  result,
  query,
}: {
  result: CommandCenterArchivedAgentResult;
  query: string;
}) {
  const ProviderIcon = useProviderIcon(result.provider, result.serverId);
  const Icon = useMemo(() => withUnistyles(ProviderIcon, providerIconMapping), [ProviderIcon]);
  return (
    <View style={styles.rowMain}>
      <View style={styles.iconSlot}>
        <Icon size={16} />
      </View>
      <View style={styles.textContent}>
        <QueryHighlightedText
          query={query}
          text={result.title}
          style={styles.title}
          numberOfLines={1}
        />
        <SubtitleWithTimestamp
          query={query}
          subtitle=""
          activityAt={result.activityAt}
          testID="command-center-archived-agent-subtitle"
        />
      </View>
    </View>
  );
}

function WorkspaceResultMain({
  result,
  query,
  backdrop,
}: {
  result: CommandCenterWorkspaceResult;
  query: string;
  backdrop: SurfaceBackdrop;
}) {
  return (
    <View style={styles.rowMain}>
      <View style={styles.iconSlot}>
        {/* An archived workspace runs nothing, so it has no status to show. */}
        {result.archived ? (
          <DecorativeProjectIcon project={result.project} />
        ) : (
          <WorkspaceResultIcon result={result} backdrop={backdrop} />
        )}
      </View>
      <View style={styles.textContent}>
        <QueryHighlightedText
          query={query}
          text={result.title}
          style={styles.title}
          numberOfLines={1}
        />
        <SubtitleWithTimestamp
          query={query}
          subtitle={result.subtitle}
          activityAt={result.activityAt}
          testID="command-center-workspace-subtitle"
        />
        {result.matchedAgent ? (
          <MatchedAgentLine agent={result.matchedAgent} serverId={result.serverId} query={query} />
        ) : null}
      </View>
    </View>
  );
}

/**
 * Text with the query's terms marked. Marks use the same matcher options the rows were ranked
 * with, so a mark always points at something that made the row match.
 */
function QueryHighlightedText({
  query,
  text,
  ...props
}: { query: string } & Omit<HighlightedTextProps, "ranges">) {
  const ranges = useMemo(() => findHighlightRanges(query, text), [query, text]);
  return <HighlightedText text={text} ranges={ranges} {...props} />;
}

/**
 * The subtitle line of a workspace or agent row. The timestamp is its own text so a long branch
 * truncates without pushing the time out of view, and so the time is never part of what the
 * query matches against. It keeps itself current while the command center stays open.
 */
function SubtitleWithTimestamp({
  query,
  subtitle,
  activityAt,
  testID,
}: {
  query: string;
  subtitle: string;
  activityAt: Date | null;
  testID: string;
}) {
  const timeAgo = useTimeAgo(activityAt);
  return (
    <View style={styles.subtitleLine}>
      <QueryHighlightedText
        query={query}
        text={subtitle}
        style={[styles.subtitle, styles.subtitleText]}
        numberOfLines={1}
        testID={testID}
      />
      {timeAgo ? (
        <Text style={styles.subtitle} numberOfLines={1} testID="command-center-result-timestamp">
          {/* Non-breaking: web collapses a leading plain space in its own flex item. */}
          {subtitle ? `\u00a0· ${timeAgo}` : timeAgo}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * The third line of a workspace that matched only through one of its agents: which agent, so the
 * user can tell why the row is here. It starts on the title's rail.
 */
function MatchedAgentLine({
  agent,
  serverId,
  query,
}: {
  agent: CommandCenterWorkspaceAgent;
  serverId: string;
  query: string;
}) {
  const ProviderIcon = useProviderIcon(agent.provider, serverId);
  const Icon = useMemo(() => withUnistyles(ProviderIcon, providerIconMapping), [ProviderIcon]);
  return (
    <View style={styles.agentLine} testID="command-center-workspace-agent">
      <View style={styles.agentLineIcon}>
        <Icon size={12} />
      </View>
      <QueryHighlightedText
        query={query}
        text={agent.title}
        style={[styles.subtitle, styles.subtitleText]}
        numberOfLines={1}
      />
    </View>
  );
}

const providerIconMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

function WorkspaceResultIcon({
  result,
  backdrop,
}: {
  result: CommandCenterWorkspaceResult;
  backdrop: SurfaceBackdrop;
}) {
  const statusBucket = useWorkspaceStatus(result.serverId, result.workspaceId);
  return (
    <StatusIcon statusBucket={statusBucket} size={16} backdrop={backdrop}>
      <DecorativeProjectIcon project={result.project} />
    </StatusIcon>
  );
}

/**
 * The same project icon the sidebar's workspace rows lead with: its image, or a lettered square.
 * Hidden from assistive tech so the fallback's initial does not prefix the row's name.
 */
function DecorativeProjectIcon({ project }: { project: CommandCenterWorkspaceResult["project"] }) {
  const initial = projectIconPlaceholderLabelFromDisplayName(project.name).charAt(0).toUpperCase();
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
      <ProjectIconView
        iconDataUri={project.iconDataUri}
        initial={initial}
        projectViewKey={project.viewKey}
        size={16}
        textStyle={styles.projectIconFallbackText}
      />
    </View>
  );
}

function ResultContent({
  result,
  query,
  backdrop,
}: {
  result: CommandCenterResult;
  query: string;
  backdrop: SurfaceBackdrop;
}) {
  if (result.kind === "file") {
    return (
      <View style={styles.rowContent}>
        <View style={styles.rowMain}>
          <View style={styles.iconSlot} testID="command-center-file-icon">
            <MaterialFileIcon fileName={result.title} size={16} />
          </View>
          <Text style={styles.fileLine} numberOfLines={1} testID="command-center-file-line">
            <QueryHighlightedText
              query={query}
              text={result.title}
              style={styles.fileName}
              testID="command-center-file-name"
            />
            {result.subtitle ? (
              <Text style={styles.filePath} testID="command-center-file-path">
                {" "}
                <QueryHighlightedText query={query} text={result.subtitle} />
              </Text>
            ) : null}
          </Text>
        </View>
      </View>
    );
  }
  if (result.kind === "workspace") {
    const key = result.id.slice("workspace:".length);
    return (
      <View style={styles.rowContent} testID={`command-center-workspace-${key}`}>
        <WorkspaceResultMain result={result} query={query} backdrop={backdrop} />
      </View>
    );
  }
  // Archived agent rows draw themselves in ArchivedAgentResultRow.
  if (result.kind === "archived-agent") return null;
  if (result.kind === "show-all") {
    const ShowAllIcon = result.icon;
    return (
      <View style={styles.rowContent}>
        <View style={styles.rowMain}>
          <View style={styles.iconSlot}>
            <ShowAllIcon size={16} />
          </View>
          <Text style={styles.showAllTitle} numberOfLines={1}>
            {result.title}
          </Text>
        </View>
        {result.shortcutKeys ? (
          <Shortcut chord={result.shortcutKeys} style={styles.rowShortcut} />
        ) : null}
      </View>
    );
  }
  const presentation = result.contribution.presentation;
  const Icon = presentation.icon;
  if (presentation.kind === "action") {
    return (
      <View style={styles.rowContent}>
        <View style={styles.rowMain}>
          {Icon ? (
            <View style={styles.iconSlot}>
              <Icon size={16} />
            </View>
          ) : null}
          <View style={styles.textContent}>
            <QueryHighlightedText
              query={query}
              text={presentation.title}
              style={styles.title}
              numberOfLines={1}
            />
            {presentation.subtitle ? (
              <QueryHighlightedText
                query={query}
                text={presentation.subtitle}
                style={styles.subtitle}
                numberOfLines={1}
              />
            ) : null}
          </View>
        </View>
        {presentation.shortcutKeys ? (
          <Shortcut chord={presentation.shortcutKeys} style={styles.rowShortcut} />
        ) : null}
      </View>
    );
  }
  return (
    <View style={styles.rowContent}>
      <View style={styles.rowMain}>
        {Icon ? (
          <View style={styles.iconSlot}>
            <Icon size={16} />
          </View>
        ) : null}
        <View style={styles.breadcrumb}>
          {presentation.path.map((part, index) => (
            <View
              key={presentation.path.slice(0, index + 1).join("\u0000")}
              style={styles.breadcrumbPart}
            >
              {index > 0 ? <ThemedChevronRight size={13} strokeWidth={2} /> : null}
              <QueryHighlightedText
                query={query}
                text={part}
                style={
                  index === presentation.path.length - 1 ? styles.title : styles.breadcrumbGroup
                }
                numberOfLines={1}
              />
            </View>
          ))}
        </View>
      </View>
      {presentation.selected ? (
        <View style={styles.iconSlot}>
          <ThemedCheck size={16} strokeWidth={2.2} />
        </View>
      ) : null}
    </View>
  );
}

function SectionRow({ row }: { row: Extract<CommandCenterListRow, { kind: "section" }> }) {
  const style = useMemo(() => [styles.section, { height: row.height }], [row.height]);
  return (
    <View style={style}>
      {row.divider ? <View style={styles.sectionDivider} /> : null}
      {row.title ? <Text style={styles.sectionLabel}>{row.title}</Text> : null}
    </View>
  );
}

// Escape arrives without asking; it is registered for `agent.interrupt` anyway.
// Backspace stays off deliberately — on web it returns a tab to All when the field is empty,
// but a registered command would stop the search field deleting text.

const TAB_PLACEHOLDER_KEYS = {
  all: "shell.commandCenter.placeholder",
  workspaces: "shell.commandCenter.workspacePlaceholder",
  files: "shell.commandCenter.filePlaceholder",
  archived: "shell.commandCenter.archivedPlaceholder",
  actions: "shell.commandCenter.actionPlaceholder",
} as const satisfies Record<CommandCenterTab, string>;

/** The search field names what the tab searches; All names only the kinds on offer. */
function placeholderKey(tab: CommandCenterTab, tabs: readonly CommandCenterTab[]) {
  if (tab === "all" && !tabs.includes("files")) {
    return "shell.commandCenter.placeholderWithoutFiles";
  }
  return TAB_PLACEHOLDER_KEYS[tab];
}

export function CommandCenter() {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const listRef = useRef<FlatList<CommandCenterListRow>>(null);
  const bottomSheetListRef = useRef<BottomSheetFlatListMethods>(null);
  const bottomSheetInputRef = useRef<EditingTextInputHandle>(null);
  const [interaction] = useState(() =>
    createCommandCenterInteraction((offset) => {
      const list = listRef.current ?? bottomSheetListRef.current;
      list?.scrollToOffset({ offset, animated: false });
    }),
  );
  const state = useCommandCenterState(
    isCompact ? COMMAND_CENTER_LIST_METRICS.compact : COMMAND_CENTER_LIST_METRICS.desktop,
    interaction,
  );
  const showBottomSheet = isCompact && usesCompactBottomSheet;
  const modalLayer = useGlobalOverlayLayer("modal", state.open);
  const { sheetRef, handleSheetChange, handleSheetDismiss } = useIsolatedBottomSheetVisibility({
    visible: state.open,
    isEnabled: showBottomSheet,
    onClose: state.close,
  });

  const handleListLayout = useCallback(
    (event: LayoutChangeEvent) => {
      interaction.layout(event.nativeEvent.layout.height);
    },
    [interaction],
  );
  const handleListScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      interaction.scrolled(event.nativeEvent.contentOffset.y);
    },
    [interaction],
  );
  useEffect(() => {
    if (!showBottomSheet || !state.open) return;
    const timer = setTimeout(() => bottomSheetInputRef.current?.focus(), 300);
    return () => clearTimeout(timer);
  }, [showBottomSheet, state.open]);

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<CommandCenterListRow>) =>
      item.kind === "section" ? (
        <SectionRow row={item} />
      ) : (
        <ResultRow
          result={item.result}
          height={item.height}
          query={state.query}
          active={item.result.id === state.activeId}
          onSelect={state.select}
        />
      ),
    [state.activeId, state.query, state.select],
  );
  const getItemLayout = useCallback(
    (_data: ArrayLike<CommandCenterListRow> | null | undefined, index: number) => ({
      index,
      length: state.rows[index].height,
      offset: state.offsets[index],
    }),
    [state.offsets, state.rows],
  );
  const keyExtractor = useCallback((row: CommandCenterListRow) => row.key, []);
  const listMetrics = isCompact
    ? COMMAND_CENTER_LIST_METRICS.compact
    : COMMAND_CENTER_LIST_METRICS.desktop;
  const empty = useMemo(() => {
    if (state.showArchivedSkeleton) {
      return <ArchivedTabSkeleton rowHeight={listMetrics.twoLineRow} />;
    }
    if (state.searchError || state.searchPending) return null;
    return (
      <Text style={styles.emptyText} testID="command-center-empty">
        {state.emptyText}
      </Text>
    );
  }, [
    listMetrics,
    state.emptyText,
    state.searchError,
    state.searchPending,
    state.showArchivedSkeleton,
  ]);
  const footer = useMemo(
    () =>
      state.remoteSearchFooterText && state.rows.length > 0 ? (
        <Text style={styles.footerText}>{state.remoteSearchFooterText}</Text>
      ) : null,
    [state.remoteSearchFooterText, state.rows.length],
  );
  const searchError = useMemo(
    () =>
      state.searchError ? (
        <Text
          accessibilityLiveRegion="polite"
          style={styles.errorText}
          testID="command-center-file-search-error"
        >
          {t("common.errors.error")}: {state.searchError}
        </Text>
      ) : null,
    [state.searchError, t],
  );
  const commonListProps = {
    data: state.rows,
    renderItem,
    keyExtractor,
    getItemLayout,
    ListEmptyComponent: empty,
    ListFooterComponent: footer,
    onEndReached: state.loadMore,
    onEndReachedThreshold: 0.5,
    style: styles.results,
    testID: "command-center-results",
    keyboardShouldPersistTaps: KEYBOARD_SHOULD_PERSIST_TAPS,
    showsVerticalScrollIndicator: false,
    initialNumToRender: 12,
    maxToRenderPerBatch: 10,
    windowSize: 5,
    onLayout: handleListLayout,
    onScroll: handleListScroll,
    onScrollBeginDrag: interaction.beginManualScroll,
    onTouchStart: interaction.beginManualScroll,
    ...(isWeb
      ? {
          onWheel: interaction.beginManualScroll,
          onMouseDown: interaction.beginManualScroll,
        }
      : {}),
    scrollEventThrottle: 16,
  };
  const submit = useCallback(() => state.key({ key: "Enter" }), [state]);
  const handleOverlayKeyDown = useCallback(
    (event: KeyboardInputEvent) => {
      if (!state.key(event)) return false;
      event.preventDefault();
      return true;
    },
    [state],
  );
  const setOverlayScope = useOverlayRegistration({
    keys: ["Escape", "Enter", "ArrowUp", "ArrowDown", "Tab"],
    active: state.open,
    layer: modalLayer,
    onKeyDown: handleOverlayKeyDown,
  });

  const tabOptions = useMemo<SegmentedControlOption<CommandCenterTab>[]>(
    () =>
      state.tabs.map((tab) => ({
        value: tab,
        label: t(`shell.commandCenter.tabs.${tab}`),
        testID: `command-center-tab-${tab}`,
      })),
    [state.tabs, t],
  );
  const tabs = (
    <SegmentedControl
      options={tabOptions}
      value={state.tab}
      onValueChange={state.selectTab}
      size="sm"
      testID="command-center-tabs"
    />
  );
  const placeholder = t(placeholderKey(state.tab, state.tabs));

  if (showBottomSheet) {
    return (
      <IsolatedBottomSheetModal
        ref={sheetRef}
        contextBridge={null}
        snapPoints={COMMAND_CENTER_SNAP_POINTS}
        index={0}
        enableDynamicSizing={false}
        onChange={handleSheetChange}
        onDismiss={handleSheetDismiss}
        backdropOpacity={0.45}
        enablePanDownToClose
        backgroundStyle={styles.sheetBackground}
        handleIndicatorStyle={styles.sheetHandle}
        keyboardBehavior="extend"
        keyboardBlurBehavior="restore"
        accessible={false}
      >
        <OverlayLayerProvider layer={modalLayer}>
          <View style={styles.header} testID="command-center-header">
            <View style={styles.searchRow}>
              <ThemedBottomSheetTextInput
                testID="command-center-input"
                ref={bottomSheetInputRef}
                initialValue={state.query}
                variant="bottom-sheet"
                onChangeText={state.setQuery}
                onSubmitEditing={submit}
                placeholder={placeholder}
                style={[styles.input, styles.growingInput]}
                autoCapitalize="none"
                autoCorrect={false}
                autoFocus
              />
              <FileSearchLoadingIndicator
                loading={state.remoteSearchLoading}
                label={state.remoteSearchLoadingLabel}
              />
            </View>
          </View>
          <View style={styles.tabBar}>{tabs}</View>
          {searchError}
          <BottomSheetFlatList ref={bottomSheetListRef} {...commonListProps} />
        </OverlayLayerProvider>
      </IsolatedBottomSheetModal>
    );
  }
  if (!state.open) return null;
  return (
    <OverlayLayerProvider layer={modalLayer}>
      <Modal visible transparent animationType="fade" onRequestClose={state.close}>
        <View style={styles.overlay}>
          <Pressable style={styles.backdrop} onPress={state.close} />
          <View ref={setOverlayScope} testID="command-center-panel" style={styles.panel}>
            <View style={styles.header} testID="command-center-header">
              <View style={styles.searchRow}>
                <ThemedTextInput
                  testID="command-center-input"
                  ref={state.inputRef}
                  initialValue={state.query}
                  onChangeText={state.setQuery}
                  placeholder={placeholder}
                  style={[styles.input, styles.growingInput]}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoFocus
                />
                <FileSearchLoadingIndicator
                  loading={state.remoteSearchLoading}
                  label={state.remoteSearchLoadingLabel}
                />
              </View>
            </View>
            <View style={styles.tabBar}>{tabs}</View>
            {searchError}
            <FlatList ref={listRef} {...commonListProps} />
          </View>
        </View>
      </Modal>
    </OverlayLayerProvider>
  );
}

const ARCHIVED_SKELETON_ROWS = [
  { key: "0", opacity: 1, titleWidth: "44%", subtitleWidth: "34%" },
  { key: "1", opacity: 0.85, titleWidth: "56%", subtitleWidth: "40%" },
  { key: "2", opacity: 0.7, titleWidth: "38%", subtitleWidth: "28%" },
  { key: "3", opacity: 0.55, titleWidth: "50%", subtitleWidth: "36%" },
  { key: "4", opacity: 0.4, titleWidth: "42%", subtitleWidth: "30%" },
] as const;

function ArchivedTabSkeleton({ rowHeight }: { rowHeight: number }) {
  const { t } = useTranslation();
  const pulse = useSkeletonPulse();
  return (
    <View
      testID="command-center-archived-skeleton"
      accessibilityRole="progressbar"
      accessibilityLabel={t("common.states.loading")}
    >
      {ARCHIVED_SKELETON_ROWS.map((row) => (
        <View key={row.key} style={[styles.row, { height: rowHeight, opacity: row.opacity }]}>
          <View style={styles.rowContent}>
            <View style={styles.rowMain}>
              <View style={styles.iconSlot}>
                <SkeletonPulse pulse={pulse} style={styles.skeletonIcon} />
              </View>
              <View style={styles.textContent}>
                <SkeletonPulse
                  pulse={pulse}
                  style={[styles.skeletonTitle, { width: row.titleWidth }]}
                />
                <SkeletonPulse
                  pulse={pulse}
                  style={[styles.skeletonSubtitle, { width: row.subtitleWidth }]}
                />
              </View>
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

function FileSearchLoadingIndicator({ loading, label }: { loading: boolean; label: string }) {
  return (
    <View style={styles.fileSearchStatus} testID="command-center-file-search-status">
      {loading ? (
        <View
          accessibilityLabel={label}
          accessibilityRole="progressbar"
          testID="command-center-file-search-loading"
        >
          <ThemedLoadingSpinner size={14} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  overlay: {
    flex: 1,
    justifyContent: "flex-start",
    alignItems: "center",
    paddingTop: theme.spacing[12],
  },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0, 0, 0, 0.5)" },
  panel: {
    width: 640,
    height: 560,
    maxWidth: "92%",
    maxHeight: "80%",
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    overflow: "hidden",
    backgroundColor: theme.colors.surface0,
    ...theme.shadow.lg,
  },
  header: {
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  // Below the divider, above the list. The first section label brings its own top gap, so the
  // pills sit with equal space above and below. A fixed bar, so switching tabs never moves the
  // field or the list.
  tabBar: {
    paddingHorizontal: theme.spacing[4],
    paddingTop: COMMAND_CENTER_SECTION_GAP,
  },
  input: {
    fontSize: theme.fontSize.base,
    paddingVertical: theme.spacing[1],
    color: theme.colors.foreground,
    outlineWidth: 0,
  },
  growingInput: { flex: 1, minWidth: 0 },
  searchRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  fileSearchStatus: { width: 14, height: 14, alignItems: "center", justifyContent: "center" },
  results: { flex: 1 },
  // Sections and rows take their height from list-metrics; these styles only place content in it.
  section: { justifyContent: "flex-end" },
  sectionLabel: {
    paddingHorizontal: theme.spacing[4],
    paddingBottom: COMMAND_CENTER_SECTION_GAP,
    fontSize: theme.fontSize.sm,
    lineHeight: COMMAND_CENTER_LINE_HEIGHT.sectionLabel,
    color: theme.colors.foregroundMuted,
  },
  sectionDivider: {
    height: 1,
    marginVertical: COMMAND_CENTER_SECTION_GAP,
    backgroundColor: theme.colors.border,
  },
  row: { paddingHorizontal: theme.spacing[4], justifyContent: "center" },
  activeRow: { backgroundColor: theme.colors.surface1 },
  archivedRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  archivedPressTarget: { ...StyleSheet.absoluteFill },
  // Lets presses on the content through to the press target under it.
  archivedContent: { flex: 1, minWidth: 0, flexDirection: "row", pointerEvents: "none" },
  showAllTitle: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    lineHeight: COMMAND_CENTER_LINE_HEIGHT.singleLine,
  },
  footerText: {
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[2],
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  skeletonIcon: {
    width: 16,
    height: 16,
    borderRadius: projectIconRadius(16),
    backgroundColor: theme.colors.surface2,
  },
  skeletonTitle: {
    height: 12,
    marginVertical: theme.spacing[1],
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.colors.surface2,
  },
  skeletonSubtitle: {
    height: 10,
    marginTop: theme.spacing[1],
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.colors.surface2,
  },
  rowContent: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  rowMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[3],
  },
  textContent: { flex: 1, minWidth: 0 },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    lineHeight: COMMAND_CENTER_LINE_HEIGHT.title,
    flexShrink: 1,
  },
  fileLine: {
    flex: 1,
    minWidth: 0,
    fontSize: theme.fontSize.base,
    lineHeight: COMMAND_CENTER_LINE_HEIGHT.singleLine,
  },
  fileName: { color: theme.colors.foreground },
  filePath: { color: theme.colors.foregroundMuted },
  subtitle: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: COMMAND_CENTER_LINE_HEIGHT.subtitle,
  },
  subtitleLine: { flexDirection: "row", minWidth: 0 },
  subtitleText: { flexShrink: 1, minWidth: 0 },
  agentLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1.5],
    minWidth: 0,
    height: COMMAND_CENTER_LINE_HEIGHT.agent,
  },
  agentLineIcon: { width: 12, alignItems: "center", justifyContent: "center" },
  iconSlot: {
    width: 16,
    height: COMMAND_CENTER_LINE_HEIGHT.singleLine,
    alignItems: "center",
    justifyContent: "center",
  },
  projectIconFallbackText: { fontSize: 9 },
  rowShortcut: { flexShrink: 0 },
  breadcrumb: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
  },
  breadcrumbPart: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    flexShrink: 1,
  },
  breadcrumbGroup: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    lineHeight: COMMAND_CENTER_LINE_HEIGHT.singleLine,
    flexShrink: 0,
  },
  emptyText: {
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[6],
    textAlign: "center",
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
  errorText: {
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.base,
  },
  sheetBackground: { backgroundColor: theme.colors.surface0 },
  sheetHandle: { backgroundColor: theme.colors.palette.zinc[600] },
}));
