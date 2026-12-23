import * as Clipboard from "expo-clipboard";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import Copy from "lucide-react-native/icons/copy";
import Info from "lucide-react-native/icons/info";
import OctagonAlert from "lucide-react-native/icons/octagon-alert";
import TriangleAlert from "lucide-react-native/icons/triangle-alert";
import WandSparkles from "lucide-react-native/icons/wand-sparkles";
import type { LucideIcon } from "lucide-react-native";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { StatusBadge, type StatusBadgeVariant } from "@/components/ui/status-badge";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { useToast } from "@/contexts/toast-context";
import { settingsStyles } from "@/styles/settings";
import { describeErrorCode } from "./catalogue";
import { guidanceActionFor } from "./guidance";
import { groupRepeatedIssues, isUnresolved, representativeIssueEntry } from "./grouping";
import {
  filterErrorEntries,
  selectErrorHistoryCodes,
  selectErrorHistoryDeviceIds,
  useErrorHistoryStore,
} from "./store";
import { formatErrorHistoryReport } from "./redact";
import { filterAuthorizedEntries } from "./scope";
import type {
  DeviceErrorEntry,
  ErrorAction,
  ErrorHistoryAuthorizedScope,
  ErrorHistoryFilters,
  ErrorResolutionState,
  ErrorSeverity,
} from "./types";

export interface ErrorHistoryFollowUp {
  (entry: DeviceErrorEntry, action: Exclude<ErrorAction, "copy">): void | Promise<void>;
}

interface ErrorHistorySectionProps {
  authorizedScope?: ErrorHistoryAuthorizedScope | null;
  onFollowUp?: ErrorHistoryFollowUp;
  /** A containing disclosure may already name this section. */
  heading?: boolean;
}

const SNAP_LIMIT = 8;

const QUICK_FILTERS = ["all", "unresolved"] as const;
type QuickFilter = (typeof QUICK_FILTERS)[number];

const DATE_RANGES: ReadonlyArray<{ id: string; hours: number | null }> = [
  { id: "all", hours: null },
  { id: "24h", hours: 24 },
  { id: "7d", hours: 24 * 7 },
  { id: "30d", hours: 24 * 30 },
];

const RESOLUTION_FILTERS: ReadonlyArray<ErrorResolutionState | "all"> = [
  "all",
  "open",
  "retrying",
  "resolved",
  "dismissed",
  "superseded",
];

const GUIDANCE_LABEL_KEY = {
  regrant: "howRegrant",
  restart: "howRestart",
  retry: "howRetry",
} as const;

const GUIDANCE_TEXT_KEY = {
  regrant: "followUpRegrant",
  restart: "followUpRestart",
  retry: "followUpRetry",
} as const;

const SEVERITY_ICON: Record<ErrorSeverity, LucideIcon> = {
  info: Info,
  warning: TriangleAlert,
  error: CircleAlert,
  fatal: OctagonAlert,
};

function sinceForRange(hours: number | null): string | null {
  if (hours === null) return null;
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

function severityLabelKey(severity: string): string {
  switch (severity) {
    case "fatal":
      return "fatal";
    case "error":
      return "error";
    case "warning":
      return "warning";
    default:
      return "info";
  }
}

function resolutionVariant(state: ErrorResolutionState): StatusBadgeVariant {
  if (state === "resolved") return "success";
  if (state === "dismissed" || state === "superseded") return "muted";
  return "warning";
}

function formatLocalTime(at: string): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return at;
  return date.toLocaleString();
}

/**
 * The settings Help & diagnostics surface. It presents recent issues as readable cards with
 * quick filters, plain-language guidance, redacted copy and collapsible technical details,
 * while keeping the existing advanced device/code/date/status filters, resolution controls,
 * dismissal, per-device/full clear and authorized-scope rules. Guidance actions open
 * instructions and never change an entry's resolution.
 */
export function ErrorHistorySection({
  authorizedScope = null,
  onFollowUp,
  heading = true,
}: ErrorHistorySectionProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const entries = useErrorHistoryStore((state) => state.entries);
  const setResolution = useErrorHistoryStore((state) => state.setResolution);
  const clearDevice = useErrorHistoryStore((state) => state.clearDevice);
  const clearAll = useErrorHistoryStore((state) => state.clearAll);
  const [quick, setQuick] = useState<QuickFilter>("unresolved");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [techId, setTechId] = useState<string | null>(null);
  const [deviceFilter, setDeviceFilter] = useState<string | null>(null);
  const [codeFilter, setCodeFilter] = useState<string | null>(null);
  const [resolutionFilter, setResolutionFilter] = useState<ErrorResolutionState | "all">("all");
  const [rangeId, setRangeId] = useState<string>("all");

  const scoped = useMemo(
    () => filterAuthorizedEntries(entries, authorizedScope),
    [entries, authorizedScope],
  );
  const deviceIds = useMemo(() => selectErrorHistoryDeviceIds(scoped), [scoped]);
  const codes = useMemo(() => selectErrorHistoryCodes(scoped), [scoped]);
  const filters = useMemo<ErrorHistoryFilters>(
    () => ({
      deviceId: deviceFilter,
      code: codeFilter,
      resolution: resolutionFilter,
      from: sinceForRange(DATE_RANGES.find((range) => range.id === rangeId)?.hours ?? null),
    }),
    [deviceFilter, codeFilter, resolutionFilter, rangeId],
  );
  const filtered = useMemo(() => {
    const afterQuick = quick === "all" ? scoped : scoped.filter(isUnresolved);
    return filterErrorEntries(afterQuick, filters);
  }, [scoped, quick, filters]);
  const allGroups = useMemo(() => groupRepeatedIssues(scoped), [scoped]);
  const grouped = useMemo(() => {
    const matchingIds = new Set(filtered.map((entry) => entry.id));
    return allGroups.flatMap((group) => {
      const matching = group.entries.filter((entry) => matchingIds.has(entry.id));
      return matching.length ? [{ ...group, entry: representativeIssueEntry(matching) }] : [];
    });
  }, [allGroups, filtered]);
  const visible = showAll ? grouped : grouped.slice(0, SNAP_LIMIT);
  const canClear = !authorizedScope;
  const unresolvedCount = useMemo(
    () => allGroups.filter((group) => group.entries.some(isUnresolved)).length,
    [allGroups],
  );

  const copyEntries = useCallback(
    async (entriesToCopy: DeviceErrorEntry[]) => {
      try {
        await Clipboard.setStringAsync(formatErrorHistoryReport(entriesToCopy));
        toast.copied(t("settings.diagnostics.errorHistory.copied"));
      } catch {
        toast.error(t("settings.diagnostics.errorHistory.copyFailed"));
      }
    },
    [t, toast],
  );

  const copyAll = useCallback(async () => {
    if (filtered.length === 0) return;
    try {
      await Clipboard.setStringAsync(formatErrorHistoryReport(filtered));
      toast.copied(t("settings.diagnostics.errorHistory.copiedAll"));
    } catch {
      toast.error(t("settings.diagnostics.errorHistory.copyFailed"));
    }
  }, [filtered, t, toast]);

  const followUp = useCallback(
    (entry: DeviceErrorEntry, action: Exclude<ErrorAction, "copy">, guidance: string) => {
      // The guidance button always has a real local effect. A production composition that
      // omits onFollowUp still surfaces the next-step instructions; either path is
      // guidance only and never marks the issue retrying, resolved or "in progress".
      if (onFollowUp) {
        void onFollowUp(entry, action);
        return;
      }
      toast.show(guidance);
    },
    [onFollowUp, toast],
  );

  const handleToggleFilters = useCallback(() => setFiltersOpen((value) => !value), []);
  const handleShowAll = useCallback(() => setShowAll(true), []);
  const filtersAccessibilityState = useMemo(() => ({ expanded: filtersOpen }), [filtersOpen]);

  const quickOptions = useMemo(
    () =>
      QUICK_FILTERS.map((value) => ({
        value,
        label: t(
          value === "all"
            ? "settings.diagnostics.errorHistory.quickAllCount"
            : "settings.diagnostics.errorHistory.quickUnresolvedCount",
          { count: value === "all" ? allGroups.length : unresolvedCount },
        ),
        testID: `error-history-quick-${value}`,
      })),
    [t, allGroups.length, unresolvedCount],
  );

  return (
    <SettingsSection
      title={t("settings.diagnostics.errorHistory.recentTitle")}
      heading={heading}
      testID="error-history-section"
    >
      <View style={styles.subheadingRow}>
        <Text style={styles.subheading}>
          {t("settings.diagnostics.errorHistory.recentSubtitle")}
        </Text>
      </View>

      <View style={styles.toolbar}>
        <SegmentedControl
          options={quickOptions}
          value={quick}
          onValueChange={setQuick}
          size="sm"
          testID="error-history-quick"
        />
        <View style={styles.toolbarActions}>
          <Button
            variant="ghost"
            size="sm"
            onPress={handleToggleFilters}
            accessibilityState={filtersAccessibilityState}
            testID="error-history-filters-toggle"
          >
            {t("settings.diagnostics.errorHistory.filtersToggle")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onPress={copyAll}
            disabled={filtered.length === 0}
            testID="error-history-copy-all"
          >
            {t("settings.diagnostics.errorHistory.copyAll")}
          </Button>
        </View>
      </View>

      {filtersOpen ? (
        <FilterChips
          deviceIds={deviceIds}
          deviceFilter={deviceFilter}
          onDeviceFilter={setDeviceFilter}
          codes={codes}
          codeFilter={codeFilter}
          onCodeFilter={setCodeFilter}
          resolutionFilter={resolutionFilter}
          onResolutionFilter={setResolutionFilter}
          rangeId={rangeId}
          onRangeId={setRangeId}
        />
      ) : null}

      {grouped.length === 0 ? (
        <View style={settingsStyles.card}>
          <View style={styles.emptyRow}>
            <Text style={styles.hint}>{t("settings.diagnostics.errorHistory.emptyHint")}</Text>
          </View>
        </View>
      ) : (
        <View style={styles.list}>
          {visible.map((group) => (
            <GroupedIssueCard
              key={group.key}
              entries={group.entries}
              entry={group.entry}
              expansionId={group.key}
              canClear={canClear}
              expanded={expandedId === group.key}
              techOpen={techId === group.key}
              onToggleExpand={setExpandedId}
              onToggleTech={setTechId}
              onCopyEntries={copyEntries}
              onFollowUp={followUp}
              onResolution={setResolution}
              onClearDevice={clearDevice}
            />
          ))}
          {!showAll && grouped.length > SNAP_LIMIT ? (
            <Button
              variant="ghost"
              size="sm"
              onPress={handleShowAll}
              testID="error-history-show-all"
            >
              {t("settings.diagnostics.errorHistory.showAll", { count: grouped.length })}
            </Button>
          ) : null}
        </View>
      )}

      <Text style={styles.sourceNote} testID="error-history-source">
        {authorizedScope
          ? t("settings.diagnostics.errorHistory.scopedSource")
          : t("settings.diagnostics.errorHistory.localSource")}
      </Text>

      {canClear ? (
        <Button
          variant="ghost"
          size="sm"
          onPress={clearAll}
          disabled={scoped.length === 0}
          testID="error-history-clear"
        >
          {t("settings.diagnostics.errorHistory.clearAll")}
        </Button>
      ) : null}
    </SettingsSection>
  );
}

function GroupedIssueCard({
  entries,
  onCopyEntries,
  onResolution,
  ...props
}: Omit<Parameters<typeof IssueCard>[0], "onCopy" | "onResolution"> & {
  entries: DeviceErrorEntry[];
  onCopyEntries: (entries: DeviceErrorEntry[]) => void;
  onResolution: (ids: string | readonly string[], state: ErrorResolutionState) => void;
}) {
  const handleCopy = useCallback(() => onCopyEntries(entries), [entries, onCopyEntries]);
  const handleCopyOccurrence = useCallback(
    (entry: DeviceErrorEntry) => onCopyEntries([entry]),
    [onCopyEntries],
  );
  const handleResolution = useCallback(
    (id: string, state: ErrorResolutionState) => {
      onResolution(
        entries
          .filter((entry) => entry.id === id || (state !== "open" && isUnresolved(entry)))
          .map((entry) => entry.id),
        state,
      );
    },
    [entries, onResolution],
  );
  return (
    <IssueCard
      {...props}
      occurrenceCount={entries.length}
      onCopy={handleCopy}
      onResolution={handleResolution}
    >
      {entries.length > 1 ? (
        <OccurrenceHistory
          entries={entries}
          canClear={props.canClear}
          onCopy={handleCopyOccurrence}
          onFollowUp={props.onFollowUp}
          onResolution={onResolution}
          onClearDevice={props.onClearDevice}
        />
      ) : null}
    </IssueCard>
  );
}

function IssueCard({
  entry,
  expansionId = entry.id,
  occurrenceCount,
  occurrence = false,
  children,
  canClear,
  expanded,
  techOpen,
  onToggleExpand,
  onToggleTech,
  onCopy,
  onFollowUp,
  onResolution,
  onClearDevice,
}: {
  entry: DeviceErrorEntry;
  expansionId?: string;
  occurrenceCount?: number;
  occurrence?: boolean;
  children?: ReactNode;
  canClear: boolean;
  expanded: boolean;
  techOpen: boolean;
  onToggleExpand: (id: string | null) => void;
  onToggleTech: (id: string | null) => void;
  onCopy: (entry: DeviceErrorEntry) => void;
  onFollowUp: (
    entry: DeviceErrorEntry,
    action: Exclude<ErrorAction, "copy">,
    guidance: string,
  ) => void;
  onResolution: (id: string, state: ErrorResolutionState) => void;
  onClearDevice: (deviceId: string) => void;
}) {
  const { t } = useTranslation();
  const described = describeErrorCode(entry.code);
  const guidance = guidanceActionFor(described.allowedActions);
  const statusLabel = t(`settings.diagnostics.errorHistory.resolution.${entry.resolutionState}`);
  const guidanceLabel = guidance
    ? t(`settings.diagnostics.errorHistory.${GUIDANCE_LABEL_KEY[guidance]}`)
    : "";
  const guidanceText = guidance
    ? t(`settings.diagnostics.errorHistory.${GUIDANCE_TEXT_KEY[guidance]}`)
    : entry.userMessage;

  const handleToggle = useCallback(
    () => onToggleExpand(expanded ? null : expansionId),
    [expansionId, expanded, onToggleExpand],
  );
  const handleToggleTech = useCallback(
    () => onToggleTech(techOpen ? null : expansionId),
    [expansionId, techOpen, onToggleTech],
  );
  const handleGuidance = useCallback(() => {
    if (guidance) onFollowUp(entry, guidance, guidanceText);
  }, [entry, guidance, guidanceText, onFollowUp]);
  const handleCopy = useCallback(() => onCopy(entry), [entry, onCopy]);
  const handleResolve = useCallback(
    () => onResolution(entry.id, "resolved"),
    [entry.id, onResolution],
  );
  const handleReopen = useCallback(() => onResolution(entry.id, "open"), [entry.id, onResolution]);
  const handleDismiss = useCallback(
    () => onResolution(entry.id, "dismissed"),
    [entry.id, onResolution],
  );
  const handleClear = useCallback(
    () => onClearDevice(entry.deviceId),
    [entry.deviceId, onClearDevice],
  );

  const cardStyle = useMemo(() => [styles.card, expanded && styles.cardExpanded], [expanded]);
  const issueAccessibilityState = useMemo(() => ({ expanded }), [expanded]);
  const techAccessibilityState = useMemo(() => ({ expanded: techOpen }), [techOpen]);
  const testPrefix = occurrence ? "error-history-occurrence" : "error-history";

  return (
    <View
      style={cardStyle}
      testID={`error-history-${occurrence ? "occurrence" : "issue"}-${entry.id}`}
    >
      <Pressable
        onPress={handleToggle}
        accessibilityRole="button"
        accessibilityState={issueAccessibilityState}
        aria-expanded={expanded}
        accessibilityLabel={occurrence ? formatLocalTime(entry.at) : entry.userMessage}
        testID={`error-history-${occurrence ? "occurrence" : "issue"}-toggle-${entry.id}`}
        style={styles.cardHeader}
      >
        <IssueHeading
          entry={entry}
          occurrence={occurrence}
          occurrenceCount={occurrenceCount}
          guidanceText={!expanded && guidance ? guidanceText : null}
        />
        {expanded ? (
          <ChevronDown size={16} color={styles.chevron.color} />
        ) : (
          <ChevronRight size={16} color={styles.chevron.color} />
        )}
      </Pressable>

      {expanded ? (
        <View style={styles.cardBody}>
          <View style={styles.actions}>
            {guidance ? (
              <Button
                variant="secondary"
                size="sm"
                leftIcon={WandSparkles}
                onPress={handleGuidance}
                testID={`error-history-guidance-${entry.id}`}
              >
                {guidanceLabel}
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              leftIcon={Copy}
              onPress={handleCopy}
              testID={`${testPrefix}-copy-${entry.id}`}
            >
              {t("settings.diagnostics.errorHistory.copyDetails")}
            </Button>
          </View>

          <View style={styles.block}>
            <Text style={styles.blockTitle}>
              {t("settings.diagnostics.errorHistory.whatToDoNext")}
            </Text>
            <Text style={styles.blockText}>{guidance ? guidanceText : entry.userMessage}</Text>
          </View>

          <Pressable
            onPress={handleToggleTech}
            accessibilityRole="button"
            accessibilityState={techAccessibilityState}
            aria-expanded={techOpen}
            testID={`${testPrefix}-tech-toggle-${entry.id}`}
            style={styles.techToggle}
          >
            <Text style={styles.blockTitle}>
              {t("settings.diagnostics.errorHistory.technicalDetails")}
            </Text>
            {techOpen ? (
              <ChevronDown size={16} color={styles.chevron.color} />
            ) : (
              <ChevronRight size={16} color={styles.chevron.color} />
            )}
          </Pressable>
          {techOpen ? (
            <View style={styles.techBox} testID={`${testPrefix}-tech-${entry.id}`}>
              <TechRow label={t("settings.diagnostics.errorHistory.techCode")} value={entry.code} />
              <TechRow
                label={t("settings.diagnostics.errorHistory.techLocalTime")}
                value={formatLocalTime(entry.at)}
              />
              <TechRow
                label={t("settings.diagnostics.errorHistory.filterDevice")}
                value={`${entry.deviceId} · ${t(`settings.diagnostics.errorHistory.severity.${severityLabelKey(entry.severity)}`)}`}
              />
              <TechRow
                label={t("settings.diagnostics.errorHistory.filterResolution")}
                value={statusLabel}
              />
              {entry.sessionId ? (
                <TechRow
                  label={t("settings.diagnostics.errorHistory.techSession")}
                  value={entry.sessionId}
                />
              ) : null}
              <TechRow
                label={t("settings.diagnostics.errorHistory.techTransport")}
                value={entry.transport}
              />
              {Object.entries(entry.context).map(([key, value]) => (
                <TechRow key={key} label={key} value={value} />
              ))}
              <Text style={styles.techReview}>
                {t("settings.diagnostics.errorHistory.techReview")}
              </Text>
            </View>
          ) : null}

          <View style={styles.actions}>
            {entry.resolutionState === "resolved" ? (
              <ActionButton
                label={t("settings.diagnostics.errorHistory.action.reopen")}
                onPress={handleReopen}
              />
            ) : (
              <ActionButton
                label={t("settings.diagnostics.errorHistory.action.resolve")}
                onPress={handleResolve}
              />
            )}
            <ActionButton
              label={t("settings.diagnostics.errorHistory.action.dismiss")}
              onPress={handleDismiss}
            />
            {canClear ? (
              <ActionButton
                label={t("settings.diagnostics.errorHistory.clearDeviceLabel")}
                onPress={handleClear}
                accessibilityLabel={t("settings.diagnostics.errorHistory.clearDevice", {
                  device: entry.deviceLabel,
                })}
              />
            ) : null}
          </View>
          {children}
        </View>
      ) : null}
    </View>
  );
}

function IssueHeading({
  entry,
  occurrence,
  occurrenceCount = 0,
  guidanceText,
}: {
  entry: DeviceErrorEntry;
  occurrence: boolean;
  occurrenceCount?: number;
  guidanceText: string | null;
}) {
  const { t } = useTranslation();
  const SeverityIcon = SEVERITY_ICON[entry.severity];
  const title = occurrence ? formatLocalTime(entry.at) : entry.userMessage;
  const meta = occurrence
    ? t(`settings.diagnostics.errorHistory.severity.${entry.severity}`)
    : `${entry.deviceLabel} · ${formatLocalTime(entry.at)}`;
  return (
    <>
      {!occurrence ? (
        <View style={styles.severityIcon}>
          <SeverityIcon size={16} color={severityGlyphStyle(entry.severity).color} />
        </View>
      ) : null}
      <View style={styles.cardHeading}>
        <Text style={styles.cardTitle}>{title}</Text>
        {!occurrence && guidanceText ? (
          <Text style={styles.cardGuidance} numberOfLines={2}>
            {guidanceText}
          </Text>
        ) : null}
        <View style={styles.cardMeta}>
          <Text style={styles.cardMetaText} numberOfLines={1}>
            {meta}
          </Text>
          {occurrenceCount > 1 ? (
            <Text style={styles.cardMetaText}>
              {t("settings.diagnostics.errorHistory.occurrences", { count: occurrenceCount })}
            </Text>
          ) : null}
          <StatusBadge
            label={t(`settings.diagnostics.errorHistory.resolution.${entry.resolutionState}`)}
            variant={resolutionVariant(entry.resolutionState)}
          />
        </View>
      </View>
    </>
  );
}

function OccurrenceHistory({
  entries,
  ...actions
}: {
  entries: DeviceErrorEntry[];
} & Pick<
  Parameters<typeof IssueCard>[0],
  "canClear" | "onCopy" | "onFollowUp" | "onResolution" | "onClearDevice"
>) {
  const { t } = useTranslation();
  const [limit, setLimit] = useState(SNAP_LIMIT);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [techId, setTechId] = useState<string | null>(null);
  const handleMore = useCallback(() => setLimit((value) => value + SNAP_LIMIT), []);
  return (
    <View style={styles.block} testID="error-history-occurrences">
      <Text style={styles.blockTitle}>{t("settings.diagnostics.errorHistory.historyTitle")}</Text>
      <Text style={styles.blockText}>{t("settings.diagnostics.errorHistory.historyHint")}</Text>
      {entries.slice(0, limit).map((entry) => (
        <IssueCard
          key={entry.id}
          entry={entry}
          occurrence
          expanded={expandedId === entry.id}
          techOpen={techId === entry.id}
          onToggleExpand={setExpandedId}
          onToggleTech={setTechId}
          {...actions}
        />
      ))}
      {limit < entries.length ? (
        <Button variant="ghost" size="sm" onPress={handleMore}>
          {t("settings.diagnostics.errorHistory.moreOccurrences")}
        </Button>
      ) : null}
    </View>
  );
}

function TechRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.techRow}>
      <Text style={styles.techLabel}>{label}</Text>
      <Text style={styles.techValue}>{value}</Text>
    </View>
  );
}

interface FilterChipsProps {
  deviceIds: string[];
  deviceFilter: string | null;
  onDeviceFilter: (value: string | null) => void;
  codes: string[];
  codeFilter: string | null;
  onCodeFilter: (value: string | null) => void;
  resolutionFilter: ErrorResolutionState | "all";
  onResolutionFilter: (value: ErrorResolutionState | "all") => void;
  rangeId: string;
  onRangeId: (value: string) => void;
}

function FilterChips({
  deviceIds,
  deviceFilter,
  onDeviceFilter,
  codes,
  codeFilter,
  onCodeFilter,
  resolutionFilter,
  onResolutionFilter,
  rangeId,
  onRangeId,
}: FilterChipsProps) {
  const { t } = useTranslation();
  const allLabel = t("settings.diagnostics.errorHistory.filterAll");
  const deviceOptions = useMemo(
    () => [{ value: null, label: allLabel }, ...deviceIds.map((id) => ({ value: id, label: id }))],
    [allLabel, deviceIds],
  );
  const codeOptions = useMemo(
    () => [
      { value: null, label: allLabel },
      ...codes.slice(0, 12).map((code) => ({ value: code, label: code })),
    ],
    [allLabel, codes],
  );
  const resolutionOptions = useMemo(
    () =>
      RESOLUTION_FILTERS.map((value) => ({
        value,
        label: t(`settings.diagnostics.errorHistory.resolution.${value}`),
      })),
    [t],
  );
  const rangeOptions = useMemo(
    () =>
      DATE_RANGES.map((range) => ({
        value: range.id,
        label: t(`settings.diagnostics.errorHistory.range.${range.id}`),
      })),
    [t],
  );
  return (
    <View style={styles.filterBlock} testID="error-history-advanced-filters">
      <Text style={styles.filterLabel}>{t("settings.diagnostics.errorHistory.filterDevice")}</Text>
      <ChipRow options={deviceOptions} selected={deviceFilter} onSelect={onDeviceFilter} />
      <Text style={styles.filterLabel}>{t("settings.diagnostics.errorHistory.filterCode")}</Text>
      <ChipRow options={codeOptions} selected={codeFilter} onSelect={onCodeFilter} />
      <Text style={styles.filterLabel}>
        {t("settings.diagnostics.errorHistory.filterResolution")}
      </Text>
      <ChipRow
        options={resolutionOptions}
        selected={resolutionFilter}
        onSelect={onResolutionFilter}
      />
      <Text style={styles.filterLabel}>{t("settings.diagnostics.errorHistory.filterDate")}</Text>
      <ChipRow options={rangeOptions} selected={rangeId} onSelect={onRangeId} />
    </View>
  );
}

function ChipRow<T extends string | null>({
  options,
  selected,
  onSelect,
}: {
  options: ReadonlyArray<{ value: T; label: string }>;
  selected: T;
  onSelect: (value: T) => void;
}) {
  return (
    <View style={styles.chipRow}>
      {options.map((option) => (
        <Chip
          key={option.value ?? "__all__"}
          value={option.value}
          label={option.label}
          selected={option.value === selected}
          onSelect={onSelect}
        />
      ))}
    </View>
  );
}

function Chip<T extends string | null>({
  value,
  label,
  selected,
  onSelect,
}: {
  value: T;
  label: string;
  selected: boolean;
  onSelect: (value: T) => void;
}) {
  const handlePress = useCallback(() => onSelect(value), [onSelect, value]);
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  const style = useMemo(() => [styles.chip, selected && styles.chipSelected], [selected]);
  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityState={accessibilityState}
      accessibilityLabel={label}
      style={style}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

function ActionButton({
  label,
  onPress,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  accessibilityLabel?: string;
}) {
  const style = useCallback(
    ({ pressed }: { pressed: boolean }) => [
      styles.actionButton,
      pressed && styles.actionButtonPressed,
    ],
    [],
  );
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={style}
    >
      <Text style={styles.actionButtonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  subheadingRow: { marginTop: theme.spacing[1] },
  subheading: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    marginTop: theme.spacing[3],
    marginBottom: theme.spacing[2],
  },
  toolbarActions: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[1],
  },
  list: { gap: theme.spacing[2] },
  card: {
    backgroundColor: theme.colors.surface1,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: "hidden",
  },
  cardExpanded: { borderColor: theme.colors.borderAccent },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
  },
  severityIcon: {
    width: 32,
    height: 32,
    borderRadius: theme.borderRadius.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface3,
  },
  severityGlyph_info: { color: theme.colors.foregroundMuted },
  severityGlyph_warning: { color: theme.colors.statusWarning },
  severityGlyph_error: { color: theme.colors.statusDanger },
  severityGlyph_fatal: { color: theme.colors.statusDanger },
  cardHeading: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  cardTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  cardGuidance: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  cardMeta: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  cardMetaText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    flexShrink: 1,
  },
  cardBody: {
    paddingHorizontal: theme.spacing[4],
    paddingBottom: theme.spacing[4],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing[3],
    gap: theme.spacing[3],
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  block: { gap: theme.spacing[1] },
  blockTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  blockText: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  techToggle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 32,
  },
  techBox: {
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing[3],
    gap: theme.spacing[1],
  },
  techRow: { flexDirection: "row", gap: theme.spacing[2] },
  techLabel: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    minWidth: 96,
  },
  techValue: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, flexShrink: 1 },
  techReview: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    marginTop: theme.spacing[1],
  },
  actionButton: {
    paddingVertical: theme.spacing[1],
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  actionButtonPressed: { backgroundColor: theme.colors.surface2 },
  actionButtonText: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  filterBlock: { gap: theme.spacing[2], marginBottom: theme.spacing[2] },
  filterLabel: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  chip: {
    paddingVertical: theme.spacing[1],
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  chipSelected: { borderColor: theme.colors.foreground },
  chipText: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  chipTextSelected: { color: theme.colors.foreground, fontWeight: theme.fontWeight.medium },
  emptyRow: { padding: theme.spacing[4] },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  sourceNote: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    marginTop: theme.spacing[2],
  },
  chevron: { color: theme.colors.foregroundMuted },
}));

function severityGlyphStyle(severity: ErrorSeverity) {
  switch (severity) {
    case "warning":
      return styles.severityGlyph_warning;
    case "error":
      return styles.severityGlyph_error;
    case "fatal":
      return styles.severityGlyph_fatal;
    default:
      return styles.severityGlyph_info;
  }
}
