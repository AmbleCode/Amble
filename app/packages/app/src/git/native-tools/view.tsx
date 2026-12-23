import { GitOperationBanner } from "./operation-banner";
import { GitToolsLoadState } from "./load-state";
import { GitMetadataRecovery, isMetadataLimitNotice } from "./maintenance-recovery";
import { useGitToolsCopy } from "./use-copy";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";
import type { GitToolsOperation } from "@getpaseo/protocol/git-tools";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import { withUnistyles } from "react-native-unistyles";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SelectField } from "@/components/ui/select-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import { RetainedPanel } from "@/components/retained-panel";
import { GitStashWorkspace } from "./stash-view";
import type { GitStashSelection } from "./stash-selection";
import { GitChanges } from "./changes";
import { GitBranches, GitMore, type OpenOperation } from "./management";
import type { GitConfirmation } from "./operation-sheet";
import type { GitToolsGuard, GitToolsModel, GitToolsState } from "./model";
import { gitToolsStyles as styles } from "./styles";
import { useSessionStore } from "@/stores/session-store";
import type { GitFileReadActions } from "./file-read-menu";
import { GitReplayRuntime, type GitReplayBinding } from "./replay-runtime";
import { GitConflictVersionsView } from "./conflict-versions";
import { useGitLfsInspection } from "./lfs-view";

export type GitToolsView = "changes" | "branches" | "stashes" | "more";
const ThemedRefresh = withUnistyles(RefreshCw, (theme) => ({
  size: theme.iconSize.sm,
  color: theme.colors.foregroundMuted,
}));
export interface GitReviewSelection {
  stash?: GitStashSelection;
  stashRecoveryOpen?: boolean;
  view: GitToolsView;
  path: string | null;
  side: "working" | "staged";
  reviewOpen?: boolean;
}

export interface GitToolsWorkbenchProps {
  desktopChanges?: boolean;
  changesHeader?: ReactNode;
  changesQuery?: string;
  onChangesQueryChange?: (query: string) => void;
  changesEmptyContent?: ReactNode;
  /** Repository Changes and advanced tools share the existing model and review owner. */
  presentation?: "all" | "changes" | "tools";
  showRefresh?: boolean;
  model: GitToolsModel;
  state: GitToolsState;
  selection: GitReviewSelection;
  onSelectionChange: (selection: GitReviewSelection) => void;
  enabled: boolean;
  open: OpenOperation;
  confirm: (value: GitConfirmation) => void;
  openFile: (path: string) => void;
  readScope?: { serverId: string; workspaceId: string };
  onFileHistory?: (path: string) => void;
  onFileBlame?: (path: string) => void;
}
export function GitToolsWorkbench(props: GitToolsWorkbenchProps) {
  const render = useCallback(
    (replay: GitReplayBinding | null) => <GitToolsWorkbenchView {...props} replay={replay} />,
    [props],
  );
  if (props.readScope)
    return (
      <GitReplayRuntime
        scope={props.readScope}
        model={props.model}
        state={props.state}
        enabled={props.enabled}
        confirm={props.confirm}
      >
        {render}
      </GitReplayRuntime>
    );
  return <GitToolsWorkbenchView {...props} />;
}
function GitToolsWorkbenchView({
  presentation = "all",
  desktopChanges = false,
  changesHeader,
  changesQuery,
  onChangesQueryChange,
  changesEmptyContent,
  showRefresh = true,
  model,
  state,
  selection,
  onSelectionChange,
  enabled,
  open,
  confirm,
  openFile,
  readScope,
  onFileHistory,
  onFileBlame,
  replay,
}: GitToolsWorkbenchProps & { replay?: GitReplayBinding | null }) {
  const copy = useGitToolsCopy();
  const compact = useIsCompactFormFactor();
  const [width, setWidth] = useState(0);
  const [conflictPath, setConflictPath] = useState<string | null>(null);
  const closeVersions = useCallback(() => setConflictPath(null), []);
  const [mounted, setMounted] = useState<Set<GitToolsView>>(() => new Set([selection.view]));
  const layout = useCallback(
    (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width),
    [],
  );
  const options = useMemo(
    () =>
      [
        { value: "changes" as const, label: copy("Changes"), testID: "git-tools-view-tab-changes" },
        {
          value: "branches" as const,
          label: copy("Branches"),
          testID: "git-tools-view-tab-branches",
        },
        { value: "stashes" as const, label: copy("Stashes"), testID: "git-tools-view-tab-stashes" },
        { value: "more" as const, label: copy("More"), testID: "git-tools-view-tab-more" },
      ].filter(
        (option) =>
          presentation === "all" ||
          (presentation === "changes" ? option.value === "changes" : option.value !== "changes"),
      ),
    [copy, presentation],
  );
  const selectView = useCallback(
    (view: GitToolsView) => {
      setMounted((previous) => new Set([...previous, view]));
      onSelectionChange({ ...selection, view });
    },
    [onSelectionChange, selection],
  );
  const selectFile = useCallback(
    (path: string | null, side: "working" | "staged") => {
      model.selectFile(path, side);
      onSelectionChange({ ...selection, path, side, reviewOpen: !!path });
    },
    [model, onSelectionChange, selection],
  );
  const selectStash = useCallback(
    (stash: GitStashSelection) => onSelectionChange({ ...selection, stash }),
    [selection, onSelectionChange],
  );
  const selectStashRecovery = useCallback(
    (stashRecoveryOpen: boolean) => onSelectionChange({ ...selection, stashRecoveryOpen }),
    [selection, onSelectionChange],
  );
  const refresh = useCallback(() => {
    void model.refresh();
  }, [model]);
  const closeReview = useCallback(
    () => onSelectionChange({ ...selection, reviewOpen: false }),
    [onSelectionChange, selection],
  );
  const execute = useCallback(
    (operation: GitToolsOperation, guard?: GitToolsGuard) => model.execute(operation, guard),
    [model],
  );
  const snapshot = state.snapshot;
  const lfs = useGitLfsInspection({
    scope: readScope,
    enabled,
    active: selection.view === "changes",
  });
  const readFeatures = useSessionStore((store) =>
    readScope ? store.sessions[readScope.serverId]?.serverInfo?.features : undefined,
  );
  const readActions = useMemo<GitFileReadActions>(
    () => ({
      lfs: lfs.action,
      history: enabled && readFeatures?.gitToolsHistory === true ? onFileHistory : undefined,
      blame:
        enabled && snapshot?.head && readFeatures?.gitToolsBlame === true ? onFileBlame : undefined,
      versions: canCompareVersions(
        enabled,
        !!readScope,
        readFeatures?.gitToolsConflictVersions === true,
      )
        ? setConflictPath
        : undefined,
    }),
    [
      enabled,
      lfs.action,
      readFeatures?.gitToolsHistory,
      readFeatures?.gitToolsBlame,
      readFeatures?.gitToolsConflictVersions,
      readScope,
      snapshot?.head,
      onFileHistory,
      onFileBlame,
    ],
  );
  return (
    <View style={styles.root} onLayout={layout} testID="git-tools-panel">
      {state.notice ? (
        <Text
          style={[styles.muted, styles.stack]}
          accessibilityLiveRegion="polite"
          testID="git-tools-notice"
        >
          {copy(state.notice)}
        </Text>
      ) : null}
      <GitOperationBanner
        snapshot={snapshot}
        model={model}
        compact={compact}
        enabled={enabled}
        confirm={confirm}
        replay={replay}
      />
      <GitWorkbenchNavigation
        presentation={presentation}
        showRefresh={showRefresh}
        width={width}
        compact={compact}
        options={options}
        view={selection.view}
        select={selectView}
        refresh={refresh}
        state={state}
      />
      <GitToolsLoadState state={state} refresh={refresh} canRefresh={model.canRefresh()} />
      {state.load === "error" && isMetadataLimitNotice(state.notice) ? (
        <GitMetadataRecovery scope={readScope} retry={refresh} />
      ) : null}
      {snapshot && state.load !== "unsupported" ? (
        <>
          {presentation !== "tools" && mounted.has("changes") ? (
            <RetainedPanel active={selection.view === "changes"}>
              <RetainedPanel active={!conflictPath}>
                <GitChanges
                  desktop={desktopChanges}
                  railHeader={changesHeader}
                  query={changesQuery}
                  onQueryChange={onChangesQueryChange}
                  emptyContent={changesEmptyContent}
                  state={state}
                  model={model}
                  wide={width >= 760}
                  enabled={enabled}
                  select={selectFile}
                  reviewOpen={selection.reviewOpen === true}
                  onCloseReview={closeReview}
                  openFile={openFile}
                  readActions={readActions}
                  confirm={confirm}
                />
              </RetainedPanel>
              {conflictPath && readScope ? (
                <RetainedPanel active={!!conflictPath}>
                  <GitConflictVersionsView
                    scope={readScope}
                    path={conflictPath}
                    model={model}
                    state={state}
                    enabled={enabled}
                    confirm={confirm}
                    onBack={closeVersions}
                  />
                </RetainedPanel>
              ) : null}
            </RetainedPanel>
          ) : null}
          {mounted.has("branches") ? (
            <RetainedPanel active={selection.view === "branches"}>
              <GitBranches
                notice={state.notice}
                execute={execute}
                rewrite={replay?.open}
                snapshot={snapshot}
                enabled={enabled}
                open={open}
                readScope={readScope}
              />
            </RetainedPanel>
          ) : null}
          {mounted.has("stashes") ? (
            <RetainedPanel active={selection.view === "stashes"}>
              <GitStashWorkspace
                snapshot={snapshot}
                enabled={enabled}
                open={open}
                execute={execute}
                confirm={confirm}
                scope={readScope}
                selection={selection.stash}
                recoveryOpen={selection.stashRecoveryOpen}
                onChange={selectStash}
                onRecovery={selectStashRecovery}
              />
            </RetainedPanel>
          ) : null}
          {mounted.has("more") ? (
            <RetainedPanel active={selection.view === "more"}>
              <GitMore
                readScope={readScope}
                snapshot={snapshot}
                enabled={enabled}
                open={open}
                model={model}
                state={state}
              />
            </RetainedPanel>
          ) : null}
          {lfs.overlay}
        </>
      ) : null}
    </View>
  );
}

function canCompareVersions(enabled: boolean, scoped: boolean, supported: boolean) {
  return enabled && scoped && supported;
}

function GitWorkbenchNavigation({
  presentation,
  showRefresh,
  width,
  compact,
  options,
  view,
  select,
  refresh,
  state,
}: {
  presentation: NonNullable<GitToolsWorkbenchProps["presentation"]>;
  showRefresh: boolean;
  width: number;
  compact: boolean;
  options: { value: GitToolsView; label: string; testID: string }[];
  view: GitToolsView;
  select: (view: GitToolsView) => void;
  refresh: () => void;
  state: GitToolsState;
}) {
  const copy = useGitToolsCopy();
  const selectedDisplay = useMemo(
    () => ({ label: options.find((item) => item.value === view)?.label ?? copy("Changes") }),
    [options, view, copy],
  );
  const selectOptions = useMemo(
    () => options.map((item) => ({ ...item, id: item.value })),
    [options],
  );
  if (presentation === "changes" && !showRefresh) return null;
  let navigation = null;
  if (presentation !== "changes")
    navigation =
      width < 300 ? (
        <SelectField
          field={false}
          label={copy("Git tools view")}
          title={copy("Git tools")}
          value={view}
          selectedDisplay={selectedDisplay}
          options={selectOptions}
          onChange={select}
          placeholder={copy("Select view")}
          emptyText=""
          size={compact ? "md" : "sm"}
        />
      ) : (
        <SegmentedControl
          size={compact ? "md" : "sm"}
          options={options}
          value={view}
          onValueChange={select}
        />
      );
  return (
    <View style={styles.header}>
      {navigation}
      {showRefresh ? (
        <ToolbarButton
          compact={compact}
          label={copy("Refresh")}
          onPress={refresh}
          disabled={refreshUnavailable(state)}
          testID="git-tools-refresh"
        >
          <ThemedRefresh />
        </ToolbarButton>
      ) : null}
    </View>
  );
}

function refreshUnavailable(state: GitToolsState) {
  return state.pending || ["unsupported", "offline", "loading"].includes(state.load);
}
