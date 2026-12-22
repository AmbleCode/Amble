import { useRepositoryNativeTools } from "./native-composition";
import { lazy, Suspense, useCallback, useMemo, useState } from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import type { GitToolsSnapshot } from "@getpaseo/protocol/git-tools";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { RetainedPanel, RetainedPanelActivity } from "@/components/retained-panel";
import {
  commitScopeKey,
  gitCommitDrafts,
  type CommitDraft,
  type GitReviewSelection,
  type GitOperationKind,
} from "@/git/native-tools";
import { selectIsCompactFileExplorerOpen, usePanelStore } from "@/stores/panel-store";
import { SelectField } from "@/components/ui/select-field";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { CONTROL_HEIGHTS, mapLayout } from "@/components/ui/control-geometry";
import { useIsCompactFormFactor } from "@/constants/layout";
import { usePaneContext } from "@/panels/pane-context";
import { usePanelState } from "@/panels/use-panel-state";
import { useWorkspace } from "@/stores/session-store-hooks";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useCheckoutStatusQuery, type CheckoutStatusPayload } from "@/git/use-status-query";
import { getForgePresentation } from "@/git/forge";
import { useMountedTabSet } from "@/screens/workspace/use-mounted-tab-set";
import { compactSyncLabel, isCompactRepositoryLayout } from "@/git/compact-layout";
import { RepositorySectionContent } from "./content";
import { RepositoryToolbar } from "./toolbar";
import { GithubPanelGate } from "./plugin-required";
import { RepositoryMessage, repositoryStyles } from "./list-kit";
import {
  defaultRepositoryState,
  isCoveredByExplorer,
  repositoryStateSchema,
  REPOSITORY_SECTIONS,
  type RepositorySection,
  type RepositoryState,
} from "./state";

const SECTION_IDS = [...REPOSITORY_SECTIONS];
function useRepositoryFetch(
  snapshot: GitToolsSnapshot | null,
  enabled: boolean,
  open: (kind: GitOperationKind, seed?: Record<string, string>) => void,
) {
  const remote = snapshot?.remotes.find((entry) => entry.name === "origin") ?? snapshot?.remotes[0];
  const fetch = useCallback(() => {
    if (enabled && remote) open("fetch", { remote: remote.name });
  }, [enabled, remote, open]);
  return {
    onFetch: snapshot?.canManageNetwork === true && remote ? fetch : undefined,
    fetchRemote: remote?.name,
  };
}
function showPageNavigation(section: RepositorySection, width: number, supported: boolean) {
  return width < 760 || !supported || (section !== "changes" && section !== "history");
}
const LazyRepositoryHelp = lazy(() =>
  import("./help").then(({ RepositoryHelp }) => ({ default: RepositoryHelp })),
);
function connectionMessageKey(
  connected: boolean,
  failed: boolean,
  status: CheckoutStatusPayload | null,
) {
  if (!connected) return "workspaceChrome.panels.repository.offline";
  if (failed || status?.error) return "workspaceChrome.panels.repository.statusError";
  return null;
}
function repositoryIsGit(status: CheckoutStatusPayload | null) {
  if (status?.error) return null;
  return status?.isGit ?? null;
}
const operationLabelKeys: Record<string, string> = {
  merge: "operationMerge",
  rebase: "operationRebase",
  "cherry-pick": "operationCherryPick",
  revert: "operationRevert",
};

function hasRepositorySyncStatus(status: CheckoutStatusPayload | null): boolean {
  return Boolean(
    status?.isGit &&
    status.upstreamRef &&
    status.aheadOfOrigin !== null &&
    status.behindOfOrigin !== null,
  );
}

function repositorySyncText(
  t: ReturnType<typeof useTranslation>["t"],
  status: CheckoutStatusPayload | null,
): string | null {
  if (!hasRepositorySyncStatus(status) || !status?.upstreamRef) return null;
  const ahead = status.aheadOfOrigin ?? 0;
  const behind = status.behindOfOrigin ?? 0;
  return t(
    ahead === 0 && behind === 0
      ? "workspaceChrome.panels.repository.upToDate"
      : "workspaceChrome.panels.repository.syncStatus",
    { ahead, behind, upstream: status.upstreamRef },
  );
}

function RepositoryContext({
  status,
  connected,
  failed,
  onShowChanges,
  operation,
  onShowTools,
  showDirty = false,
  compact = false,
}: {
  status: CheckoutStatusPayload | null;
  connected: boolean;
  failed: boolean;
  onShowChanges: () => void;
  operation?: string | null;
  onShowTools?: () => void;
  showDirty?: boolean;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const messageKey = connectionMessageKey(connected, failed, status);
  const connectionMessage = messageKey ? t(messageKey) : null;
  const hasSyncStatus = hasRepositorySyncStatus(status);
  const isDirty = Boolean(showDirty && status?.isGit && status.isDirty);
  if (!connectionMessage && !hasSyncStatus && !isDirty && !operation) return null;
  const syncText = repositorySyncText(t, status);
  if (compact)
    return (
      <CompactRepositoryContext
        ahead={status?.aheadOfOrigin ?? 0}
        behind={status?.behindOfOrigin ?? 0}
        hasSyncStatus={Boolean(hasSyncStatus)}
        syncText={syncText}
        isDirty={Boolean(isDirty)}
        onShowChanges={onShowChanges}
        operation={operation}
        onShowTools={onShowTools}
        connectionMessage={connectionMessage}
      />
    );
  return (
    <WideRepositoryContext
      syncText={syncText}
      isDirty={Boolean(isDirty)}
      onShowChanges={onShowChanges}
      operation={operation}
      onShowTools={onShowTools}
      connectionMessage={connectionMessage}
    />
  );
}

function WideRepositoryContext({
  syncText,
  isDirty,
  onShowChanges,
  operation,
  onShowTools,
  connectionMessage,
}: {
  syncText: string | null;
  isDirty: boolean;
  onShowChanges: () => void;
  operation?: string | null;
  onShowTools?: () => void;
  connectionMessage: string | null;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.context}>
      <View style={styles.contextRow}>
        {syncText ? <Text style={styles.metadata}>{syncText}</Text> : null}
        {isDirty ? (
          <Button variant="ghost" size="sm" onPress={onShowChanges}>
            {t("workspaceChrome.panels.repository.uncommitted")}
          </Button>
        ) : null}
        {operation ? (
          <Button
            variant="ghost"
            size="sm"
            onPress={onShowTools}
            testID="repository-operation-chip"
          >
            {t("panels.repository.gitTools.operationInProgress", {
              operation: t(`panels.repository.gitTools.${operationLabelKeys[operation]}`),
              defaultValue: "{{operation}} in progress",
            })}
          </Button>
        ) : null}
      </View>
      {connectionMessage ? (
        <Text style={styles.metadata} testID="repository-connection-state">
          {connectionMessage}
        </Text>
      ) : null}
    </View>
  );
}

/** The single-line sync/operation status chip row used by the narrow header. */
function CompactRepositoryContext({
  ahead,
  behind,
  hasSyncStatus,
  syncText,
  isDirty,
  onShowChanges,
  operation,
  onShowTools,
  connectionMessage,
}: {
  ahead: number;
  behind: number;
  hasSyncStatus: boolean;
  syncText: string | null;
  isDirty: boolean;
  onShowChanges: () => void;
  operation?: string | null;
  onShowTools?: () => void;
  connectionMessage: string | null;
}) {
  const { t } = useTranslation();
  return (
    <View style={[styles.context, styles.contextCompact]}>
      <View style={styles.contextRowCompact}>
        {hasSyncStatus ? (
          <View
            accessible
            accessibilityLabel={syncText ?? undefined}
            testID="repository-sync-status"
          >
            <StatusBadge label={compactSyncLabel(ahead, behind)} size="sm" />
          </View>
        ) : null}
        {isDirty ? (
          <Button variant="ghost" size="md" onPress={onShowChanges}>
            {t("workspaceChrome.panels.repository.uncommitted")}
          </Button>
        ) : null}
        {operation ? (
          <Button
            variant="ghost"
            size="md"
            onPress={onShowTools}
            testID="repository-operation-chip"
          >
            {t("panels.repository.gitTools.operationInProgress", {
              operation: t(`panels.repository.gitTools.${operationLabelKeys[operation]}`),
              defaultValue: "{{operation}} in progress",
            })}
          </Button>
        ) : null}
        {connectionMessage ? (
          <Text
            style={[styles.metadata, styles.compactConnection]}
            numberOfLines={1}
            testID="repository-connection-state"
          >
            {connectionMessage}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export function RepositoryPanel() {
  const { workspace: ref, host, openPreferredTarget } = usePaneContext();
  const { serverId, workspaceId } = ref;
  const compact = useIsCompactFormFactor();
  const explorerOpen = usePanelStore(selectIsCompactFileExplorerOpen);
  const [state, setState] = usePanelState(repositoryStateSchema, defaultRepositoryState);
  const onOpenCommit = useCallback(
    (sha: string) => openPreferredTarget({ kind: "commit_diff", sha }, "diffs"),
    [openPreferredTarget],
  );
  return (
    <RetainedPanelActivity active={!isCoveredByExplorer({ compact, explorerOpen, host })}>
      <GithubPanelGate serverId={serverId}>
        <RepositoryView
          serverId={serverId}
          workspaceId={workspaceId}
          state={state}
          onStateChange={setState}
          onOpenCommit={onOpenCommit}
        />
      </GithubPanelGate>
    </RetainedPanelActivity>
  );
}

function RepositorySections({
  section,
  onChange,
  width,
  compact,
  prContext,
  changesCount,
  railAligned,
}: {
  section: RepositorySection;
  onChange: (section: RepositorySection) => void;
  width: number;
  compact: boolean;
  prContext: "mr" | undefined;
  changesCount: number | null;
  railAligned: boolean;
}) {
  const { t } = useTranslation();
  const options = useMemo(() => {
    return REPOSITORY_SECTIONS.map((value) => ({
      value,
      label: t(
        value === "gitTools"
          ? "panels.repository.gitToolsLabel"
          : `workspaceChrome.panels.repository.${value}`,
        {
          context: prContext,
          ...(value === "dependencyAlerts" ? { defaultValue: "Dependency alerts" } : {}),
        },
      ),
      testID: `repository-section-${value}`,
    }));
  }, [t, prContext]);
  const selectOptions = useMemo(
    () => options.map((option) => ({ ...option, id: option.value })),
    [options],
  );
  const selectedDisplay = useMemo(
    () => ({
      label: t(
        section === "gitTools"
          ? "panels.repository.gitToolsLabel"
          : `workspaceChrome.panels.repository.${section}`,
        {
          context: prContext,
          ...(section === "dependencyAlerts" ? { defaultValue: "Dependency alerts" } : {}),
        },
      ),
    }),
    [t, section, prContext],
  );
  const narrow = isCompactRepositoryLayout(width);
  return (
    <View style={styles.navigation} testID="repository-main-navigation">
      {/* Width is 0 until the first layout; only a measured narrow panel gets the picker. */}
      {width > 0 && width < 300 ? (
        <SelectField
          field={false}
          label={t("workspaceChrome.panels.repository.section")}
          title={t("workspaceChrome.panels.repository.label")}
          value={section}
          selectedDisplay={selectedDisplay}
          options={selectOptions}
          onChange={onChange}
          placeholder={t("workspaceChrome.panels.repository.section")}
          emptyText=""
          size={compact ? "md" : "sm"}
          testID="repository-section-picker"
          triggerTestID="repository-section-trigger"
        />
      ) : (
        <View
          style={[styles.tabs, narrow && styles.segmentedTabs, railAligned && styles.railTabs]}
          accessibilityRole="tablist"
          testID="repository-sections"
        >
          {options
            .filter((option) => option.value === "changes" || option.value === "history")
            .map((option) => (
              <RepositoryMainTab
                key={option.value}
                value={option.value}
                label={option.label}
                selected={section === option.value}
                onChange={onChange}
                compact={compact}
                narrow={narrow}
                count={option.value === "changes" ? changesCount : null}
              />
            ))}
        </View>
      )}
    </View>
  );
}

function RepositoryMainTab({
  value,
  label,
  selected,
  onChange,
  compact,
  narrow,
  count,
}: {
  value: RepositorySection;
  label: string;
  selected: boolean;
  onChange: (section: RepositorySection) => void;
  compact: boolean;
  narrow: boolean;
  count: number | null;
}) {
  const press = useCallback(() => onChange(value), [onChange, value]);
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={accessibilityState}
      aria-selected={selected}
      onPress={press}
      style={[
        styles.tab,
        compact && styles.touchTab,
        narrow && styles.segmentedTab,
        selected && styles.selectedTab,
        narrow && selected && styles.segmentedTabSelected,
      ]}
      testID={`repository-section-${value}`}
    >
      <Text style={[styles.tabLabel, selected && styles.selectedTabLabel]}>{label}</Text>
      {count ? <StatusBadge label={String(count)} size="sm" /> : null}
    </Pressable>
  );
}

export function RepositoryView({
  serverId,
  workspaceId,
  ...props
}: {
  serverId: string;
  workspaceId: string;
  state: RepositoryState;
  onStateChange: (state: RepositoryState) => void;
  onOpenCommit: (sha: string) => void;
}) {
  const { t } = useTranslation();
  const workspace = useWorkspace(serverId, workspaceId);
  const workspaceKey = `${serverId}:${workspaceId}`;
  const [help, setHelp] = useState<{ workspaceKey: string; open: boolean } | null>(null);
  const showHelp = help?.workspaceKey === workspaceKey && help.open;
  const openHelp = useCallback(() => setHelp({ workspaceKey, open: true }), [workspaceKey]);
  const closeHelp = useCallback(
    () => setHelp((current) => (current ? { ...current, open: false } : null)),
    [],
  );
  const helpFallback = useMemo(
    () => (
      <View style={repositoryStyles.message}>
        <Text style={repositoryStyles.muted}>
          {t("workspaceChrome.panels.repository.help.loading")}
        </Text>
        <Button variant="ghost" size="md" onPress={closeHelp}>
          {t("workspaceChrome.panels.repository.help.back")}
        </Button>
      </View>
    ),
    [t, closeHelp],
  );
  return (
    <View style={repositoryStyles.container}>
      <RetainedPanel active={!showHelp}>
        <RepositoryWorkView
          {...props}
          serverId={serverId}
          workspaceId={workspaceId}
          onHelp={openHelp}
        />
      </RetainedPanel>
      {help?.workspaceKey === workspaceKey ? (
        <RetainedPanel active={Boolean(showHelp)}>
          <Suspense fallback={helpFallback}>
            <LazyRepositoryHelp
              key={workspaceKey}
              onClose={closeHelp}
              projectName={
                workspace?.projectDisplayName ??
                t("workspaceChrome.panels.repository.repositoryName")
              }
            />
          </Suspense>
        </RetainedPanel>
      ) : null}
    </View>
  );
}

function RepositoryWorkView(props: {
  serverId: string;
  workspaceId: string;
  state: RepositoryState;
  onStateChange: (state: RepositoryState) => void;
  onOpenCommit: (sha: string) => void;
  onHelp: () => void;
}) {
  const scope = commitScopeKey(props.serverId, props.workspaceId);
  const saveDraft = useCallback(
    (draft: CommitDraft) => {
      gitCommitDrafts.save(scope, draft);
    },
    [scope],
  );
  const readDraft = useCallback(() => gitCommitDrafts.read(scope), [scope]);
  return (
    <RepositoryScopedWorkView
      key={scope}
      {...props}
      initialDraft={readDraft()}
      saveDraft={saveDraft}
      readDraft={readDraft}
    />
  );
}

// oxlint-disable-next-line complexity -- Existing checkout, retention and native-state gates plus the compact/wide chrome placement.
function RepositoryScopedWorkView({
  serverId,
  workspaceId,
  state,
  onStateChange: setState,
  onOpenCommit,
  onHelp,
  initialDraft,
  saveDraft,
  readDraft,
}: {
  serverId: string;
  workspaceId: string;
  state: RepositoryState;
  onStateChange: (state: RepositoryState) => void;
  onOpenCommit: (sha: string) => void;
  onHelp: () => void;
  initialDraft?: CommitDraft;
  saveDraft: (draft: CommitDraft) => void;
  readDraft: () => CommitDraft;
}) {
  const { t } = useTranslation();
  const workspace = useWorkspace(serverId, workspaceId);
  const connected = useHostRuntimeIsConnected(serverId);
  const compactDevice = useIsCompactFormFactor();
  const { native, nativeEnabled, operations, onOpenFile } = useRepositoryNativeTools({
    serverId,
    workspaceId,
    state,
    workspace,
    initialDraft,
    saveDraft,
    readDraft,
  });
  const [width, setWidth] = useState(0);
  const { status, isError } = useCheckoutStatusQuery({
    serverId,
    cwd: workspace?.workspaceDirectory ?? "",
  });
  const isGit = repositoryIsGit(status);
  const section = state.section;
  const { mountedTabIds } = useMountedTabSet({
    activeTabId: section,
    allTabIds: SECTION_IDS,
    cap: SECTION_IDS.length,
  });
  const currentBranch = status?.isGit ? status.currentBranch : null;
  const prContext = getForgePresentation(workspace?.forge ?? "github").changeRequestContext;
  const selectSection = useCallback(
    (next: RepositorySection) => {
      setState({ ...state, section: next });
    },
    [setState, state],
  );
  const onShowTools = useCallback(
    () => setState({ ...state, section: "gitTools" }),
    [setState, state],
  );
  const onReviewSelectionChange = useCallback(
    (selection: GitReviewSelection) =>
      setState({
        ...state,
        gitToolsView: state.section === "changes" ? state.gitToolsView : selection.view,
        gitToolsPath: selection.path,
        gitToolsSide: selection.side,
        gitToolsReviewOpen: selection.reviewOpen ?? state.gitToolsReviewOpen,
        gitToolsStashOid: selection.stash ? selection.stash.oid : state.gitToolsStashOid,
        gitToolsStashSide: selection.stash?.side ?? state.gitToolsStashSide,
        gitToolsStashPath: selection.stash ? selection.stash.path : state.gitToolsStashPath,
        gitToolsStashReviewOpen: selection.stash?.reviewOpen ?? state.gitToolsStashReviewOpen,
        gitToolsStashRecoveryOpen: selection.stashRecoveryOpen ?? state.gitToolsStashRecoveryOpen,
      }),
    [setState, state],
  );
  const onLayout = useCallback(
    (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width),
    [],
  );
  const onShowChanges = useCallback(() => selectSection("changes"), [selectSection]);
  const onCheckoutChanged = useCallback(() => {
    void native.model.refresh();
  }, [native.model]);

  const fetchProps = useRepositoryFetch(native.state.snapshot, nativeEnabled, operations.open);
  // The rail's own unique changed paths; unknown until a native snapshot has loaded.
  const changesCount =
    native.supported && native.state.snapshot ? native.state.snapshot.files.length : null;
  // One placement decision: page-level tabs, or the header of the Changes/History rail.
  const pageNavigation = showPageNavigation(section, width, native.supported);
  const compactLayout = isCompactRepositoryLayout(width);
  const railAligned = !compactLayout && pageNavigation;
  const navigation = useMemo(
    () => (
      <RepositorySections
        section={section}
        onChange={selectSection}
        width={width}
        compact={compactDevice}
        prContext={prContext}
        changesCount={changesCount}
        railAligned={railAligned}
      />
    ),
    [section, selectSection, width, compactDevice, prContext, changesCount, railAligned],
  );
  if (!workspace?.workspaceDirectory)
    return <RepositoryMessage message={t("panels.file.directoryMissing")} />;
  const repositoryContext = (
    <RepositoryContext
      status={status}
      connected={connected}
      failed={isError}
      onShowChanges={onShowChanges}
      operation={native.state.snapshot?.inProgress}
      onShowTools={onShowTools}
      showDirty={section !== "changes" && (width < 300 || changesCount === null)}
      compact={compactLayout}
    />
  );
  return (
    <View style={repositoryStyles.container} onLayout={onLayout} testID="repository-panel">
      <RepositoryToolbar
        serverId={serverId}
        workspace={workspace}
        currentBranch={currentBranch}
        isGit={isGit}
        compact={compactDevice}
        wide={!compactLayout}
        section={section}
        onSelect={selectSection}
        onHelp={onHelp}
        onCheckoutChanged={onCheckoutChanged}
        refreshRepository={native.model.refresh}
        pending={native.supported && (native.state.pending || native.state.load === "loading")}
        {...fetchProps}
        prContext={prContext}
        statusSlot={compactLayout ? repositoryContext : undefined}
      />
      {compactLayout ? null : repositoryContext}
      {isGit === false ? (
        <RepositoryMessage message={t("workspaceChrome.panels.repository.notGit")} />
      ) : null}
      {isGit !== false ? (
        <>
          {pageNavigation ? navigation : null}
          {REPOSITORY_SECTIONS.filter((value) => mountedTabIds.has(value)).map((value) => (
            <RetainedPanel
              key={value}
              active={value === section}
              testID={`repository-retained-${value}`}
            >
              <RepositorySectionContent
                serverId={serverId}
                workspaceId={workspaceId}
                onOpenCommit={onOpenCommit}
                section={value}
                workspace={workspace}
                state={state}
                onStateChange={setState}
                nativeModel={native.model}
                nativeState={native.state}
                nativeEnabled={nativeEnabled}
                nativeSupported={native.supported}
                onReviewSelectionChange={onReviewSelectionChange}
                onOpenOperation={operations.open}
                onConfirmOperation={operations.confirm}
                onOpenFile={onOpenFile}
                railHeader={!pageNavigation && section === value ? navigation : undefined}
              />
            </RetainedPanel>
          ))}
        </>
      ) : null}
      {operations.overlays}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  context: {
    minWidth: 0,
    gap: theme.spacing[0.5],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[1],
    backgroundColor: theme.colors.surface1,
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
  },
  // The compact status lives inside the toolbar's action row, so it contributes
  // no second chrome band of its own.
  contextCompact: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    paddingHorizontal: 0,
    paddingVertical: 0,
    backgroundColor: "transparent",
    borderBottomWidth: 0,
  },
  contextRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    alignItems: "center",
  },
  contextRowCompact: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    minWidth: 0,
  },
  compactConnection: { flexShrink: 1, minWidth: 0 },
  metadata: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  navigation: {
    backgroundColor: theme.colors.surface1,
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
  },
  tabs: { flexDirection: "row", alignItems: "stretch", flexWrap: "wrap" },
  // Narrow widths present the two destinations as one sticky segmented control.
  segmentedTabs: {
    marginHorizontal: theme.spacing[2],
    marginVertical: theme.spacing[1.5],
    padding: 2,
    gap: 2,
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
  },
  // Wide sections without a rail keep the tabs where the Changes/History rail puts them.
  railTabs: {
    width: 320,
    borderRightWidth: theme.borderWidth[1],
    borderRightColor: theme.colors.border,
  },
  tab: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[1.5],
    minHeight: mapLayout(CONTROL_HEIGHTS.sm, (height) => height + theme.spacing[1]),
    paddingHorizontal: theme.spacing[3],
    borderBottomWidth: theme.borderWidth[2],
    borderBottomColor: "transparent",
  },
  touchTab: { minHeight: CONTROL_HEIGHTS.md },
  segmentedTab: {
    borderRadius: theme.borderRadius.md,
    borderBottomWidth: 0,
    minHeight: CONTROL_HEIGHTS.md,
  },
  segmentedTabSelected: {
    backgroundColor: theme.colors.surface1,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderBottomColor: theme.colors.border,
  },
  selectedTab: { borderBottomColor: theme.colors.accent },
  tabLabel: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  selectedTabLabel: { color: theme.colors.foreground, fontWeight: theme.fontWeight.medium },
}));
