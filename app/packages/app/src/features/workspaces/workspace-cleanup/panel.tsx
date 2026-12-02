import { useCallback, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { PressHighlight } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { useIsCompactFormFactor } from "@/constants/layout";
import { settingsStyles } from "@/styles/settings";
import { workspaceCleanupResources } from "@/i18n/resources/workspace-cleanup";
import type {
  WorkspaceCleanupBlocker,
  WorkspaceCleanupCandidate,
} from "@getpaseo/protocol/workspace-cleanup";
import type { WorkspaceCleanupAvailability, WorkspaceCleanupBridge } from "./contracts";
import {
  formatWorkspaceCleanupIdle,
  isWorkspaceCleanupRowSelectable,
  selectWorkspaceCleanupRows,
  workspaceCleanupBytesLabel,
  workspaceCleanupErrorLabel,
  workspaceCleanupProjectOptions,
  workspaceCleanupRemoveSummary,
  workspaceCleanupSelectionSummary,
  type WorkspaceCleanupModel,
  type WorkspaceCleanupState,
  type WorkspaceCleanupTierFilter,
  type WorkspaceCleanupSortKey,
} from "./model";
import { useWorkspaceCleanupModel } from "./use-model";

export interface WorkspaceCleanupPanelProps {
  bridge: WorkspaceCleanupBridge | null;
  computerName: string;
  availability: WorkspaceCleanupAvailability;
  active?: boolean;
  projectId?: string;
  /** Context workspace; highlighted, never preselected for removal. */
  focusWorkspaceId?: string;
  onClose?: () => void;
  onOpenWorkspace?: (workspaceId: string) => void;
}

const TIER_LABEL: Record<WorkspaceCleanupCandidate["tier"], string> = {
  ready: "Ready",
  review: "Review",
  protected: "Protected",
};

type Translation = ReturnType<typeof useTranslation>["t"];
const CLEANUP_DEFAULTS: Record<string, string> = workspaceCleanupResources.en;
const tx = (t: Translation, key: string) =>
  t(`workspaceCleanup.${key}`, { defaultValue: CLEANUP_DEFAULTS[key] ?? key });

function originReasonLabel(t: Translation, candidate: WorkspaceCleanupCandidate): string | null {
  if (candidate.reasons.includes("bot-run")) return tx(t, "reasonBotRun");
  if (candidate.reasons.includes("automation-run")) return tx(t, "reasonAutomationRun");
  return null;
}

const BLOCKER_LABEL: Record<WorkspaceCleanupBlocker, string> = {
  "main-workspace": "Main workspace",
  pinned: "Pinned",
  "workspace-unavailable": "Folder missing or unreadable",
  archiving: "Being archived",
  "running-agent": "Agent running",
  "unknown-agent-state": "Agent state unknown",
  "active-terminals": "Terminal open",
  "setup-running": "Setup running",
  "unknown-activity-state": "Terminal/setup state unknown",
  "dirty-files": "Uncommitted changes",
  "unknown-git-status": "Git state unknown",
  "unknown-upstream": "Upstream unknown",
  "unpushed-commits": "Unpushed commits",
  "branch-not-merged": "Branch not merged",
  "merge-state-unknown": "Merge state unknown",
  "open-review": "Review still open",
  "not-a-git-checkout": "Not a Git workspace",
};

const REVIEW_NOTICE_LABEL: Record<WorkspaceCleanupCandidate["reviewNotices"][number], string> = {
  "no-merged-review": "No merged review found",
  "review-unknown": "Review state unknown",
  "record-only": "Record only, folder kept",
  "size-unavailable": "Size unavailable",
};

const TIER_OPTIONS: Array<{ id: string; value: WorkspaceCleanupTierFilter; label: string }> = [
  { id: "all", value: "all", label: "All workspaces" },
  { id: "ready", value: "ready", label: "Ready" },
  { id: "review", value: "review", label: "Review" },
  { id: "protected", value: "protected", label: "Protected" },
];

const SORT_OPTIONS: Array<{ id: string; value: WorkspaceCleanupSortKey; label: string }> = [
  { id: "tier", value: "tier", label: "Readiness" },
  { id: "size", value: "size", label: "Disk size" },
  { id: "activity", value: "activity", label: "Last activity" },
  { id: "name", value: "name", label: "Workspace name" },
  { id: "project", value: "project", label: "Project" },
];

export function WorkspaceCleanupPanel(props: WorkspaceCleanupPanelProps) {
  const bridge = props.bridge;
  if (props.availability === "disconnected") {
    return (
      <View style={styles.panel}>
        <Text style={styles.title}>Clean up workspaces</Text>
        <Text style={settingsStyles.rowHint}>{props.computerName}</Text>
        <Text style={styles.notice}>
          This computer is disconnected. Reconnect it, then reopen Workspace tools to review its
          workspaces. No cleanup request was sent.
        </Text>
      </View>
    );
  }
  if (!bridge) {
    return (
      <View style={styles.panel}>
        <Text style={styles.title}>Clean up workspaces</Text>
        <Text style={settingsStyles.rowHint}>
          Workspace cleanup is not available from this app build. Update Amble, then reopen
          Workspace tools. (WORKSPACE_CLEANUP_UNAVAILABLE)
        </Text>
      </View>
    );
  }
  return <OpenWorkspaceCleanupPanel {...props} bridge={bridge} />;
}

function OpenWorkspaceCleanupPanel(
  props: WorkspaceCleanupPanelProps & { bridge: WorkspaceCleanupBridge },
) {
  const model = useWorkspaceCleanupModel({
    bridge: props.bridge,
    ...(props.projectId ? { projectId: props.projectId } : {}),
    availability: props.availability,
    active: props.active ?? true,
  });
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const compact = useIsCompactFormFactor();
  const refresh = useCallback(() => {
    void model.refresh();
  }, [model]);
  const selectedCandidates = useMemo(
    () =>
      state.selected
        .map((workspaceId) => state.candidates.find((row) => row.workspaceId === workspaceId))
        .filter((row): row is WorkspaceCleanupCandidate => Boolean(row)),
    [state.candidates, state.selected],
  );

  let body: ReactNode;
  if (state.removing) {
    body = (
      <RemovalProgress
        state={state}
        candidates={state.candidates}
        model={model}
        compact={compact}
      />
    );
  } else if (state.results) {
    body = (
      <RemovalResults state={state} candidates={state.candidates} model={model} compact={compact} />
    );
  } else if (state.confirming) {
    body = (
      <ConfirmRemoval
        selected={selectedCandidates}
        model={model}
        compact={compact}
        error={state.removeError}
      />
    );
  } else {
    body = (
      <CleanupListSection
        state={state}
        model={model}
        compact={compact}
        focusWorkspaceId={props.focusWorkspaceId}
        onOpenWorkspace={props.onOpenWorkspace}
      />
    );
  }

  return (
    <View style={styles.panel} testID="workspace-cleanup-panel">
      <View style={[styles.header, compact && styles.headerCompact]}>
        <View style={styles.headerText}>
          <Text style={styles.title}>Clean up workspaces</Text>
          <Text style={settingsStyles.rowHint}>
            {props.computerName}
            {state.scannedAt ? ` · Scanned ${formatScanTime(state.scannedAt)}` : ""}
          </Text>
        </View>
        <View style={styles.actions}>
          <Button
            size={controlSize(compact)}
            variant="outline"
            disabled={state.phase === "scanning" || state.removing}
            onPress={refresh}
          >
            Refresh
          </Button>
          {props.onClose ? (
            <Button
              size={controlSize(compact)}
              variant="ghost"
              disabled={state.removing}
              onPress={props.onClose}
            >
              Close
            </Button>
          ) : null}
        </View>
      </View>

      {state.error ? (
        <Text accessibilityRole="alert" style={settingsStyles.rowError}>
          {state.error}
        </Text>
      ) : null}
      {state.truncated ? (
        <Text style={styles.notice}>
          This host has more workspaces than one cleanup review shows. Narrow by project to review
          the rest.
        </Text>
      ) : null}
      {state.scanProgress && state.phase === "scanning" ? (
        <Text accessibilityLiveRegion="polite" style={settingsStyles.rowHint}>
          Scanning {state.scanProgress.scanned} of {state.scanProgress.total} workspaces…
        </Text>
      ) : null}
      {state.errors.length > 0 ? (
        <Text style={styles.notice}>
          Some workspaces could not be fully inspected:{" "}
          {state.errors
            .slice(0, 3)
            .map((error) => `${error.projectName}: ${error.message}`)
            .join("; ")}
        </Text>
      ) : null}

      {body}
    </View>
  );
}

function CleanupListSection(props: {
  state: WorkspaceCleanupState;
  model: WorkspaceCleanupModel;
  compact: boolean;
  focusWorkspaceId?: string;
  onOpenWorkspace?: (workspaceId: string) => void;
}) {
  const { state, model, compact } = props;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const toggleFilters = useCallback(() => setFiltersOpen((open) => !open), []);
  const filtersHidden = compact && !filtersOpen;
  const rows = useMemo(() => selectWorkspaceCleanupRows(state), [state]);
  const projects = useMemo(
    () => workspaceCleanupProjectOptions(state.candidates),
    [state.candidates],
  );
  const selected = useMemo(
    () => workspaceCleanupSelectionSummary(state.candidates, state.selected),
    [state.candidates, state.selected],
  );
  const canSelectAny = useMemo(
    () => rows.some((row) => isWorkspaceCleanupRowSelectable(row)),
    [rows],
  );
  const projectDisplay = useMemo(() => {
    if (state.filters.projectId === null) return { label: "All projects" };
    const project = projects.find((entry) => entry.id === state.filters.projectId);
    return { label: project?.name ?? "Unknown project" };
  }, [projects, state.filters.projectId]);
  const projectOptions = useMemo(
    () => [
      { id: "all", value: null, label: "All projects" },
      ...projects.map((project) => ({
        id: project.id,
        value: project.id as string | null,
        label: project.name,
        description: `${project.count} workspaces`,
      })),
    ],
    [projects],
  );
  const tierDisplay = useMemo(
    () => ({
      label: TIER_OPTIONS.find((option) => option.value === state.filters.tier)?.label ?? "",
    }),
    [state.filters.tier],
  );
  const sortDisplay = useMemo(
    () => ({
      label: `${SORT_OPTIONS.find((option) => option.value === state.sort.key)?.label ?? ""} ${
        state.sort.direction === "asc" ? "ascending" : "descending"
      }`,
    }),
    [state.sort.direction, state.sort.key],
  );
  const idleState = useMemo(() => ({ selected: state.filters.idleOnly }), [state.filters.idleOnly]);
  const onQueryChange = useCallback((value: string) => model.setQuery(value), [model]);
  const onProjectChange = useCallback(
    (projectId: string | null) => model.setProjectFilter(projectId),
    [model],
  );
  const onTierChange = useCallback(
    (tier: WorkspaceCleanupTierFilter) => model.setTierFilter(tier),
    [model],
  );
  const onSortChange = useCallback((key: WorkspaceCleanupSortKey) => model.setSort(key), [model]);
  const onToggleIdle = useCallback(
    () => model.setIdleOnly(!state.filters.idleOnly),
    [model, state.filters.idleOnly],
  );
  const onSelectAll = useCallback(() => model.selectAllVisible(), [model]);
  const onClear = useCallback(() => model.clearSelection(), [model]);
  const onOpenConfirm = useCallback(() => model.openConfirm(), [model]);
  const emptyListText = emptyListMessage(state.candidates.length);
  const reviewLabel = reviewSelectionLabel(selected.count);
  const bytesSuffix = selectedBytesSuffix(selected.bytes);

  let rowsContent: ReactNode;
  if (state.phase === "scanning" && state.candidates.length === 0) {
    rowsContent = (
      <Text accessibilityLiveRegion="polite" style={settingsStyles.rowHint}>
        Scanning workspaces…
      </Text>
    );
  } else if (rows.length === 0) {
    rowsContent = <Text style={settingsStyles.rowHint}>{emptyListText}</Text>;
  } else {
    rowsContent = (
      <ScrollView
        style={styles.list}
        contentContainerStyle={styles.listContent}
        testID="workspace-cleanup-list"
      >
        {rows.map((candidate) => (
          <CleanupRow
            key={candidate.workspaceId}
            candidate={candidate}
            selected={state.selected.includes(candidate.workspaceId)}
            focused={candidate.workspaceId === props.focusWorkspaceId}
            compact={compact}
            model={model}
            onOpenWorkspace={props.onOpenWorkspace}
          />
        ))}
      </ScrollView>
    );
  }

  return (
    <>
      <View style={styles.searchBar}>
        <View style={styles.search}>
          <FormTextInput
            initialValue={state.filters.query}
            onChangeText={onQueryChange}
            placeholder="Search workspaces"
            accessibilityLabel="Search workspaces"
            size={controlSize(compact)}
            editable={!state.removing}
          />
        </View>
        <CompactFiltersToggle
          compact={compact}
          expanded={filtersOpen}
          filters={state.filters}
          onToggle={toggleFilters}
        />
      </View>
      <View
        style={
          filtersHidden
            ? styles.hiddenFilters
            : [styles.controls, compact && styles.controlsCompact]
        }
        accessibilityElementsHidden={filtersHidden}
        importantForAccessibility={filtersHidden ? "no-hide-descendants" : "auto"}
      >
        <SelectField<string | null>
          label="Project"
          value={state.filters.projectId}
          selectedDisplay={projectDisplay}
          options={projectOptions}
          onChange={onProjectChange}
          placeholder="All projects"
          emptyText="No projects"
          size={controlSize(compact)}
        />
        <SelectField<WorkspaceCleanupTierFilter>
          label="Readiness"
          value={state.filters.tier}
          selectedDisplay={tierDisplay}
          options={TIER_OPTIONS}
          onChange={onTierChange}
          placeholder="All workspaces"
          emptyText="No readiness states"
          size={controlSize(compact)}
        />
        <SelectField<WorkspaceCleanupSortKey>
          label="Sort"
          value={state.sort.key}
          selectedDisplay={sortDisplay}
          options={SORT_OPTIONS}
          onChange={onSortChange}
          placeholder="Readiness"
          emptyText="No sort options"
          size={controlSize(compact)}
        />
        <Button
          size={controlSize(compact)}
          variant={idleButtonVariant(state.filters.idleOnly)}
          accessibilityState={idleState}
          onPress={onToggleIdle}
        >
          Idle 30+ days
        </Button>
      </View>

      <View style={styles.actions}>
        <Button
          size={controlSize(compact)}
          variant="ghost"
          disabled={!canSelectAny}
          onPress={onSelectAll}
        >
          Select all shown
        </Button>
        <Button
          size={controlSize(compact)}
          variant="ghost"
          disabled={state.selected.length === 0}
          onPress={onClear}
        >
          Clear
        </Button>
      </View>

      <Text style={styles.summary}>
        {rows.length} shown · {state.candidates.filter((row) => row.tier === "ready").length} ready
        · {selected.count} selected
        {bytesSuffix}
      </Text>
      {state.droppedSelectionCount > 0 ? (
        <Text accessibilityLiveRegion="polite" style={styles.notice}>
          {state.droppedSelectionCount} selected workspaces were dropped because they changed or
          became protected. Review the list again.
        </Text>
      ) : null}
      {state.selectionNotice ? (
        <Text accessibilityLiveRegion="polite" style={styles.notice}>
          {state.selectionNotice}
        </Text>
      ) : null}

      {rowsContent}

      <View style={[styles.footer, compact && styles.footerCompact]}>
        <Text style={settingsStyles.rowHint}>
          Protected workspaces are kept. Only reviewed selections can be removed.
        </Text>
        <Button
          size={controlSize(compact)}
          variant="default"
          disabled={selected.count === 0}
          onPress={onOpenConfirm}
        >
          {reviewLabel}
        </Button>
      </View>
    </>
  );
}

function CompactFiltersToggle({
  compact,
  expanded,
  filters,
  onToggle,
}: {
  compact: boolean;
  expanded: boolean;
  filters: WorkspaceCleanupState["filters"];
  onToggle(): void;
}) {
  const accessibilityState = useMemo(() => ({ expanded }), [expanded]);
  if (!compact) return null;
  const active = filters.projectId !== null || filters.tier !== "all" || filters.idleOnly;
  return (
    <Button size="md" variant="outline" onPress={onToggle} accessibilityState={accessibilityState}>
      Filters{active ? " · Active" : ""}
    </Button>
  );
}

function CleanupRow(props: {
  candidate: WorkspaceCleanupCandidate;
  selected: boolean;
  focused: boolean;
  compact: boolean;
  model: WorkspaceCleanupModel;
  onOpenWorkspace?: (workspaceId: string) => void;
}) {
  const { candidate, selected, focused, compact, model, onOpenWorkspace } = props;
  const { t } = useTranslation();
  const selectable = isWorkspaceCleanupRowSelectable(candidate);
  const originLabel = originReasonLabel(t, candidate);
  const blockerText = candidate.blockers
    .map((blocker) => BLOCKER_LABEL[blocker])
    .filter(Boolean)
    .join(" · ");
  const noticeText = candidate.reviewNotices
    .map((notice) => REVIEW_NOTICE_LABEL[notice])
    .filter(Boolean)
    .join(" · ");
  const accessibilityState = useMemo(
    () => ({ checked: selected, disabled: !selectable }),
    [selected, selectable],
  );
  const onToggle = useCallback(
    () => model.toggleSelection(candidate.workspaceId),
    [candidate.workspaceId, model],
  );
  const onOpen = useCallback(
    () => onOpenWorkspace?.(candidate.workspaceId),
    [candidate.workspaceId, onOpenWorkspace],
  );
  const rowStyle = useCallback(
    ({ pressed }: { pressed: boolean }) => [
      styles.row,
      compact && styles.rowCompact,
      focused && styles.rowFocused,
      selected && styles.rowSelected,
      !selectable && styles.rowProtected,
      pressed && styles.rowPressed,
    ],
    [compact, focused, selectable, selected],
  );
  const checkboxGlyph = checkboxGlyphFor(selected, selectable);

  return (
    <PressHighlight
      testID={`workspace-cleanup-row-${candidate.workspaceId}`}
      accessibilityRole="checkbox"
      accessibilityState={accessibilityState}
      accessibilityLabel={`${candidate.projectName}, ${candidate.workspaceName}, ${TIER_LABEL[candidate.tier]}${originLabel ? `, ${originLabel}` : ""}${blockerText ? `, ${blockerText}` : ""}`}
      accessibilityHint={
        selectable
          ? "Selects this workspace for removal review"
          : "This workspace cannot be selected for removal"
      }
      onPress={onToggle}
      disabled={!selectable}
      style={rowStyle}
    >
      <View style={styles.rowHeader}>
        <View style={[styles.checkbox, selected && styles.checkboxSelected]}>
          <Text style={[styles.checkboxText, selected && styles.checkboxTextSelected]}>
            {checkboxGlyph}
          </Text>
        </View>
        <View style={styles.rowTitle}>
          <Text style={styles.rowName} numberOfLines={2}>
            {candidate.workspaceName}
          </Text>
          <Text style={styles.rowSub} numberOfLines={1}>
            {candidate.projectName}
            {candidate.branch ? ` · ${candidate.branch}` : ""}
            {focused ? " · Current workspace" : ""}
          </Text>
        </View>
        <Text style={styles.rowSize}>{workspaceCleanupBytesLabel(candidate)}</Text>
      </View>
      <View style={styles.metaRow}>
        <Text style={styles.meta}>{formatWorkspaceCleanupIdle(candidate.idleDays)}</Text>
        <Text style={styles.meta}>{gitLabel(candidate)}</Text>
        {originLabel ? <StatusBadge label={originLabel} variant="muted" size="xs" /> : null}
        <StatusBadge
          label={TIER_LABEL[candidate.tier]}
          variant={candidate.tier === "ready" ? "success" : "muted"}
          size="xs"
        />
      </View>
      {blockerText ? <Text style={styles.blocker}>{blockerText}</Text> : null}
      {noticeText ? <Text style={styles.noticeText}>{noticeText}</Text> : null}
      {props.onOpenWorkspace ? (
        <PressHighlight
          accessibilityRole="button"
          accessibilityLabel={`Open ${candidate.workspaceName}`}
          onPress={onOpen}
          style={styles.openLink}
        >
          <Text style={styles.openLinkText}>Open workspace</Text>
        </PressHighlight>
      ) : null}
    </PressHighlight>
  );
}
function ConfirmRemoval(props: {
  selected: WorkspaceCleanupCandidate[];
  model: WorkspaceCleanupModel;
  compact: boolean;
  error: string | null;
}) {
  const { t } = useTranslation();
  const onConfirm = useCallback(() => {
    void props.model.confirmRemove();
  }, [props.model]);
  const onBack = useCallback(() => props.model.cancelConfirm(), [props.model]);
  const bytes = props.selected.reduce(
    (total, candidate) =>
      total +
      (candidate.size.status === "measured" || candidate.size.status === "at-least"
        ? (candidate.size.bytes ?? 0)
        : 0),
    0,
  );
  return (
    <View style={styles.block}>
      <Text style={styles.sectionTitle}>Review removal</Text>
      <Text style={styles.body}>
        {props.selected.length} workspaces selected
        {bytes > 0 ? ` · about ${formatBytes(bytes)}` : ""}
      </Text>
      <Text style={styles.notice}>
        The host rechecks each workspace immediately before archiving it. Dirty, running, pinned,
        main and changing workspaces are kept. Up to 50 workspaces can be reviewed at once, and this
        cannot be undone from this screen.
      </Text>
      <ScrollView style={styles.confirmList} contentContainerStyle={styles.listContent}>
        {props.selected.map((candidate) => {
          const originLabel = originReasonLabel(t, candidate);
          return (
            <View key={candidate.workspaceId} style={styles.confirmRow}>
              <View style={styles.rowTitle}>
                <Text style={styles.rowName} numberOfLines={2}>
                  {candidate.workspaceName}
                </Text>
                <Text style={styles.rowSub} numberOfLines={1}>
                  {candidate.projectName}
                  {candidate.branch ? ` · ${candidate.branch}` : ""}
                  {originLabel ? ` · ${originLabel}` : ""}
                </Text>
              </View>
              <Text style={styles.rowSize}>{workspaceCleanupBytesLabel(candidate)}</Text>
            </View>
          );
        })}
      </ScrollView>
      {props.error ? (
        <Text accessibilityRole="alert" style={settingsStyles.rowError}>
          {props.error}
        </Text>
      ) : null}
      <View style={[styles.actions, props.compact && styles.actionsCompact]}>
        <Button size={controlSize(props.compact)} variant="destructive" onPress={onConfirm}>
          Remove {props.selected.length} workspaces
        </Button>
        <Button size={controlSize(props.compact)} variant="ghost" onPress={onBack}>
          Back
        </Button>
      </View>
    </View>
  );
}

function RemovalProgress(props: {
  state: WorkspaceCleanupState;
  candidates: WorkspaceCleanupCandidate[];
  model: WorkspaceCleanupModel;
  compact: boolean;
}) {
  const progress = props.state.progress;
  const current = progress?.currentWorkspaceId
    ? props.candidates.find((candidate) => candidate.workspaceId === progress.currentWorkspaceId)
    : null;
  const onCancel = useCallback(() => props.model.cancelRemoval(), [props.model]);
  const progressLabel = removalProgressLabel(props.state.removalStopping, progress);
  const currentLabel = removalCurrentLabel(current, props.state.removalStopping);
  return (
    <View style={styles.block}>
      <Text style={styles.sectionTitle}>
        {props.state.removalStopping ? "Stopping removal" : "Removing workspaces"}
      </Text>
      <Text accessibilityLiveRegion="polite" style={styles.body}>
        {progressLabel}
      </Text>
      <Text style={settingsStyles.rowHint}>{currentLabel}</Text>
      {props.state.removeError ? (
        <Text accessibilityRole="alert" style={settingsStyles.rowError}>
          {props.state.removeError}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button
          size={controlSize(props.compact)}
          variant="outline"
          disabled={props.state.removalStopping}
          onPress={onCancel}
        >
          Stop after current workspace
        </Button>
      </View>
    </View>
  );
}

function RemovalResults(props: {
  state: WorkspaceCleanupState;
  candidates: WorkspaceCleanupCandidate[];
  model: WorkspaceCleanupModel;
  compact: boolean;
}) {
  const results = useMemo(() => props.state.results ?? [], [props.state.results]);
  const summary = useMemo(() => workspaceCleanupRemoveSummary(results), [results]);
  const byId = useMemo(
    () => new Map(props.candidates.map((candidate) => [candidate.workspaceId, candidate])),
    [props.candidates],
  );
  const failed = useMemo(() => results.filter((result) => result.status === "failed"), [results]);
  const onRetry = useCallback(() => props.model.retryFailed(), [props.model]);
  const onRefreshUnknown = useCallback(() => props.model.refreshAfterUnknown(), [props.model]);
  const onRefresh = useCallback(() => {
    void props.model.refresh();
  }, [props.model]);
  const onDone = useCallback(() => props.model.backToList(), [props.model]);
  const title = removalResultsTitle(props.state.cancelled, summary.failed);
  return (
    <View style={styles.block}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <Text accessibilityLiveRegion="polite" style={styles.body}>
        {summary.removed} removed · {summary.failed} kept
        {summary.reclaimedDirectories > 0
          ? ` · ${summary.reclaimedDirectories} worktree directories reclaimed`
          : ""}
      </Text>
      <Text style={styles.notice}>
        A retained directory means the workspace record was archived but the folder remains on disk.
        Refresh to review the current state.
      </Text>
      <ScrollView style={styles.confirmList} contentContainerStyle={styles.listContent}>
        {results.map((result) => {
          const candidate = byId.get(result.workspaceId);
          return (
            <View key={result.workspaceId} style={styles.resultRow}>
              <View style={styles.rowTitle}>
                <Text style={styles.rowName} numberOfLines={2}>
                  {candidate?.workspaceName ?? result.workspaceId}
                </Text>
                <Text style={styles.rowSub} numberOfLines={2}>
                  {result.message}
                </Text>
              </View>
              <Text
                style={[
                  styles.badge,
                  result.status === "failed" && styles.badgeProtected,
                  result.status === "unknown" && styles.badgeUnknown,
                ]}
              >
                {result.status === "removed" ? "Removed" : workspaceCleanupErrorLabel(result.code)}
              </Text>
            </View>
          );
        })}
      </ScrollView>
      {props.state.removeError ? (
        <Text accessibilityRole="alert" style={settingsStyles.rowError}>
          {props.state.removeError}
        </Text>
      ) : null}
      <View style={[styles.actions, props.compact && styles.actionsCompact]}>
        {failed.length > 0 ? (
          <Button size={controlSize(props.compact)} variant="outline" onPress={onRetry}>
            Retry failed workspaces
          </Button>
        ) : null}
        {summary.unknown > 0 ? (
          <Button size={controlSize(props.compact)} variant="outline" onPress={onRefreshUnknown}>
            Refresh and review again
          </Button>
        ) : (
          <Button size={controlSize(props.compact)} variant="outline" onPress={onRefresh}>
            Refresh
          </Button>
        )}
        {summary.unknown === 0 ? (
          <Button size={controlSize(props.compact)} variant="ghost" onPress={onDone}>
            Done
          </Button>
        ) : null}
      </View>
    </View>
  );
}

function emptyListMessage(candidateCount: number): string {
  if (candidateCount === 0) return "No workspaces are registered on this computer.";
  return "No workspaces match these filters.";
}

function reviewSelectionLabel(count: number): string {
  if (count === 0) return "Review selected";
  return `Review ${count} selected`;
}

function selectedBytesSuffix(bytes: number): string {
  if (bytes <= 0) return "";
  return ` - about ${formatBytes(bytes)}`;
}

function idleButtonVariant(idleOnly: boolean): "secondary" | "ghost" {
  return idleOnly ? "secondary" : "ghost";
}
function controlSize(compact: boolean): "md" | "sm" {
  return compact ? "md" : "sm";
}
function removalResultsTitle(cancelled: boolean, failed: number): string {
  if (cancelled) return "Removal stopped";
  if (failed > 0) return "Removal finished with kept workspaces";
  return "Removal finished";
}
function removalProgressLabel(
  stopping: boolean,
  progress: { done: number; total: number } | null,
): string {
  if (stopping) return "Stopping after the current workspace. Completed removals are kept.";
  if (!progress) return "Starting removal...";
  return `${Math.min(progress.done + 1, progress.total)} of ${progress.total}`;
}

function removalCurrentLabel(
  current: WorkspaceCleanupCandidate | null | undefined,
  stopping: boolean,
): string {
  if (current) return `${current.projectName} - ${current.workspaceName}`;
  if (stopping) return "Waiting for the host to acknowledge the stop.";
  return "The host is checking the next workspace.";
}
function checkboxGlyphFor(selected: boolean, selectable: boolean): string {
  if (selected) return "X";
  if (!selectable) return "-";
  return "";
}
function gitLabel(candidate: WorkspaceCleanupCandidate): string {
  if (candidate.git.state === "dirty") return "Uncommitted changes";
  if (candidate.git.state === "unknown") return "Git state unknown";
  if (candidate.git.state === "not-git") return "Not Git";
  if (candidate.git.review === "open") return "Review open";
  if (candidate.git.review === "merged") return "Review merged";
  if (candidate.git.ahead !== null && candidate.git.ahead > 0) {
    return `${candidate.git.ahead} unpushed`;
  }
  return "Clean";
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "unknown size";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  let digits = 2;
  if (value >= 100) digits = 0;
  else if (value >= 10) digits = 1;
  return `${value.toFixed(digits)} ${units[unit]}`;
}

function formatScanTime(value: string): string {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return "recently";
  try {
    return new Date(parsed).toLocaleTimeString(undefined, {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "recently";
  }
}

const styles = StyleSheet.create((theme) => ({
  panel: { flex: 1, minHeight: 0, minWidth: 0, gap: theme.spacing[3], padding: theme.spacing[4] },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  headerCompact: { flexDirection: "column", alignItems: "stretch" },
  headerText: { flexShrink: 1, minWidth: 0, gap: theme.spacing[1] },
  title: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foreground,
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2], alignItems: "center" },
  actionsCompact: { flexDirection: "column", alignItems: "stretch" },
  controls: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    alignItems: "flex-end",
  },
  controlsCompact: { flexDirection: "column", alignItems: "stretch" },
  search: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
  summary: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  notice: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    color: theme.colors.statusWarning,
  },
  searchBar: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  hiddenFilters: { display: "none" },
  list: { flexGrow: 1, flexShrink: 1, minHeight: 0 },
  listContent: { gap: theme.spacing[2] },
  row: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface1,
  },
  rowCompact: { padding: theme.spacing[3] },
  rowFocused: { borderColor: theme.colors.borderAccent },
  rowSelected: { borderColor: theme.colors.accent, backgroundColor: theme.colors.surface2 },
  rowProtected: { backgroundColor: theme.colors.surface0 },
  rowPressed: { backgroundColor: theme.colors.surface3 },
  rowHeader: { flexDirection: "row", alignItems: "flex-start", gap: theme.spacing[2] },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: theme.borderRadius.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
    flexShrink: 0,
  },
  checkboxSelected: { backgroundColor: theme.colors.accent, borderColor: theme.colors.accent },
  checkboxText: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  checkboxTextSelected: { color: theme.colors.accentForeground ?? theme.colors.primaryForeground },
  rowTitle: { flex: 1, minWidth: 0, gap: theme.spacing[0.5] },
  rowName: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foreground,
  },
  rowSub: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  rowSize: {
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
    flexShrink: 0,
  },
  metaRow: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2], alignItems: "center" },
  meta: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  badge: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.statusMerged,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.sm,
    paddingHorizontal: theme.spacing[1.5],
    paddingVertical: 1,
  },
  badgeProtected: { color: theme.colors.statusDanger },
  badgeUnknown: { color: theme.colors.statusWarning },
  blocker: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    color: theme.colors.statusDanger,
  },
  noticeText: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  openLink: { alignSelf: "flex-start", paddingVertical: theme.spacing[1] },
  openLinkText: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    color: theme.colors.accent,
  },
  block: { gap: theme.spacing[3] },
  sectionTitle: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.foreground,
  },
  body: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    color: theme.colors.foreground,
  },
  confirmList: { flexGrow: 0, flexShrink: 1, minHeight: 0 },
  confirmRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  resultRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing[3],
  },
  footerCompact: { flexDirection: "column", alignItems: "stretch" },
}));
