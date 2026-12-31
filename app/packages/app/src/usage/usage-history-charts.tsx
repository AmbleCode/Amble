// Usage history charts over the data the host already records. The breakdowns follow
// matchy233/paseo-token-tally (MIT, Copyright (c) 2026 Matchy); see THIRD_PARTY_NOTICES.md.
import type { TFunction } from "i18next";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { UsageHistorySummary } from "@getpaseo/protocol/usage-history";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { settingsStyles } from "@/styles/settings";
import {
  formatUsageHistoryTokens,
  formatUsageHistoryUsd,
  usageHistoryBucketLabel,
  usageHistoryByChat,
  usageHistoryByHourOfDay,
  usageHistoryByProject,
  usageHistoryCostTypes,
  type UsageHistoryBucketSummary,
  type UsageHistoryCostType,
  type UsageHistoryModelSummary,
  type UsageHistorySeries,
  type UsageHistorySlice,
} from "./usage-history-model";

export type HistoryBreakdownView = "models" | "projects" | "chats" | "hours";

const ROW_LIMIT = 8;
const BAR_HEIGHT = 64;

function barTitle(unit: UsageHistorySeries["unit"], useCost: boolean, t: TFunction): string {
  const title = useCost
    ? t("providerUsage.history.costOverTime", { defaultValue: "Cost over time" })
    : t("providerUsage.history.tokensOverTime", { defaultValue: "Tokens over time" });
  switch (unit) {
    case "week":
      return `${title} · ${t("providerUsage.history.perWeek", { defaultValue: "by week" })}`;
    case "month":
      return `${title} · ${t("providerUsage.history.perMonth", { defaultValue: "by month" })}`;
    case "year":
      return `${title} · ${t("providerUsage.history.perYear", { defaultValue: "by year" })}`;
    default:
      return title;
  }
}

function Bars({
  bars,
  useCost,
  labelOf,
}: {
  readonly bars: readonly UsageHistoryBucketSummary[];
  readonly useCost: boolean;
  readonly labelOf: (bucket: string, index: number) => string;
}) {
  const valueOf = (bar: UsageHistoryBucketSummary) => (useCost ? bar.costUsd : bar.tokens);
  const peak = Math.max(...bars.map(valueOf), 0);
  return (
    <View style={styles.chartBars}>
      {bars.map((bar, index) => {
        const value = valueOf(bar);
        // A quiet period keeps its column but draws no bar.
        const height = value > 0 ? Math.max(3, Math.round((value / peak) * BAR_HEIGHT)) : 0;
        return (
          <View key={bar.bucket} style={styles.chartColumn} testID="usage-history-bar">
            <View style={[styles.chartBar, { height }]} />
            <Text style={styles.chartLabel} numberOfLines={1}>
              {labelOf(bar.bucket, index)}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

export function HistoryTrend({
  series,
  useCost,
}: {
  readonly series: UsageHistorySeries;
  readonly useCost: boolean;
}) {
  const { t } = useTranslation();
  return (
    <View style={[settingsStyles.card, styles.section]} testID="usage-history-chart">
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{barTitle(series.unit, useCost, t)}</Text>
        <Text style={styles.muted}>
          {t("providerUsage.history.estimateNote", { defaultValue: "Estimate" })}
        </Text>
      </View>
      <Bars
        bars={series.bars}
        useCost={useCost}
        labelOf={(bucket) => usageHistoryBucketLabel(bucket, series.unit)}
      />
    </View>
  );
}

function ShareRow({
  name,
  detail,
  value,
  note,
  share,
}: {
  readonly name: string;
  readonly detail?: string;
  readonly value: string;
  readonly note?: string;
  /** 0 to 1 of the largest row. */
  readonly share: number;
}) {
  const fill = useMemo(() => [styles.shareFill, { width: `${share * 100}%` as const }], [share]);
  return (
    <View style={styles.row}>
      <View style={styles.rowTop}>
        <View style={styles.rowText}>
          <Text style={styles.rowName} numberOfLines={1}>
            {name}
          </Text>
          {detail ? (
            <Text style={styles.muted} numberOfLines={1}>
              {detail}
            </Text>
          ) : null}
        </View>
        <View style={styles.rowNumbers}>
          <Text style={styles.rowValue}>{value}</Text>
          {note ? <Text style={styles.muted}>{note}</Text> : null}
        </View>
      </View>
      <View style={styles.shareTrack}>
        <View style={fill} />
      </View>
    </View>
  );
}

function costTypeLabel(type: UsageHistoryCostType, t: TFunction): string {
  switch (type) {
    case "input":
      return t("providerUsage.history.costType.input", { defaultValue: "Input" });
    case "cacheRead":
      return t("providerUsage.history.costType.cacheRead", { defaultValue: "Cache read" });
    case "cacheWrite":
      return t("providerUsage.history.costType.cacheWrite", { defaultValue: "Cache write" });
    case "output":
      return t("providerUsage.history.costType.output", { defaultValue: "Output" });
    case "other":
      return t("providerUsage.history.costType.other", { defaultValue: "Not split by provider" });
  }
}

export function HistoryCostTypes({ summary }: { readonly summary: UsageHistorySummary }) {
  const { t } = useTranslation();
  const rows = usageHistoryCostTypes(summary);
  const useCost = rows.some((row) => row.costUsd > 0);
  const peak = Math.max(...rows.map((row) => (useCost ? row.costUsd : (row.tokens ?? 0))), 0);
  const tokensShort = t("providerUsage.history.tokensShort", { defaultValue: "tokens" });
  return (
    <View style={[settingsStyles.card, styles.section]} testID="usage-history-cost-types">
      <Text style={styles.sectionTitle}>
        {t("providerUsage.history.byCostType", { defaultValue: "By cost type" })}
      </Text>
      {rows.map((row) => (
        <ShareRow
          key={row.type}
          name={costTypeLabel(row.type, t)}
          value={formatUsageHistoryUsd(row.costUsd)}
          note={
            row.tokens === null
              ? undefined
              : `${formatUsageHistoryTokens(row.tokens)} ${tokensShort}`
          }
          share={peak > 0 ? (useCost ? row.costUsd : (row.tokens ?? 0)) / peak : 0}
        />
      ))}
    </View>
  );
}

interface BreakdownRow {
  readonly key: string;
  readonly name: string;
  readonly detail?: string;
  readonly costUsd: number;
  readonly tokens: number;
}

function sliceRows(
  slices: readonly UsageHistorySlice[],
  unattributed: string,
  untitled: string,
): BreakdownRow[] {
  return slices.map((slice) => ({
    key: slice.key,
    name: slice.name ?? (slice.key ? untitled : unattributed),
    costUsd: slice.costUsd,
    tokens: slice.tokens,
  }));
}

function breakdownRows(
  view: Exclude<HistoryBreakdownView, "hours">,
  summary: UsageHistorySummary,
  models: readonly UsageHistoryModelSummary[],
  t: TFunction,
): BreakdownRow[] {
  switch (view) {
    case "models":
      return models.map((model) => ({
        key: `${model.provider}:${model.model}`,
        name: model.model,
        detail: model.providerLabel,
        costUsd: model.costUsd,
        tokens: model.tokens,
      }));
    case "projects":
      return sliceRows(
        usageHistoryByProject(summary),
        t("providerUsage.history.noProject", { defaultValue: "No project" }),
        t("providerUsage.history.noProject", { defaultValue: "No project" }),
      );
    case "chats":
      return sliceRows(
        usageHistoryByChat(summary),
        t("providerUsage.history.outsideAmble", { defaultValue: "Outside Amble chats" }),
        t("providerUsage.history.untitledChat", { defaultValue: "Untitled chat" }),
      );
  }
}

function HoursOfDay({
  hourly,
  error,
  useCost,
}: {
  readonly hourly: UsageHistorySummary | undefined;
  readonly error: string | null;
  readonly useCost: boolean;
}) {
  const { t } = useTranslation();
  if (!hourly) {
    return (
      <Text style={error ? styles.errorText : styles.muted}>
        {error ??
          t("providerUsage.history.loading", { defaultValue: "Reading local transcripts…" })}
      </Text>
    );
  }
  return (
    <Bars
      bars={usageHistoryByHourOfDay(hourly)}
      useCost={useCost}
      // Every third hour, so the labels stay readable on a phone.
      labelOf={(hour, index) => (index % 3 === 0 ? hour : " ")}
    />
  );
}

export function HistoryBreakdown({
  summary,
  models,
  records,
  hourly,
  hourlyError,
  useCost,
  view,
  onViewChange,
  showAll,
  onShowAll,
}: {
  readonly summary: UsageHistorySummary;
  readonly models: readonly UsageHistoryModelSummary[];
  readonly records: number;
  readonly hourly: UsageHistorySummary | undefined;
  readonly hourlyError: string | null;
  readonly useCost: boolean;
  readonly view: HistoryBreakdownView;
  readonly onViewChange: (view: HistoryBreakdownView) => void;
  readonly showAll: boolean;
  readonly onShowAll: () => void;
}) {
  const { t } = useTranslation();
  const options = [
    {
      value: "models" as const,
      label: t("providerUsage.history.view.models", { defaultValue: "Model" }),
      testID: "usage-history-view-models",
    },
    {
      value: "projects" as const,
      label: t("providerUsage.history.view.projects", { defaultValue: "Project" }),
      testID: "usage-history-view-projects",
    },
    {
      value: "chats" as const,
      label: t("providerUsage.history.view.chats", { defaultValue: "Chat" }),
      testID: "usage-history-view-chats",
    },
    {
      value: "hours" as const,
      label: t("providerUsage.history.view.hours", { defaultValue: "Time of day" }),
      testID: "usage-history-view-hours",
    },
  ];
  const rows = view === "hours" ? [] : breakdownRows(view, summary, models, t);
  const shown = showAll ? rows : rows.slice(0, ROW_LIMIT);
  const hidden = rows.length - shown.length;
  const valueOf = (row: BreakdownRow) => (useCost ? row.costUsd : row.tokens);
  const peak = Math.max(...rows.map(valueOf), 0);
  const tokensShort = t("providerUsage.history.tokensShort", { defaultValue: "tokens" });
  return (
    <View style={[settingsStyles.card, styles.section]} testID="usage-history-breakdown">
      <SegmentedControl
        options={options}
        value={view}
        onValueChange={onViewChange}
        size="sm"
        variant="grouped"
        wrap
      />
      <Text style={styles.muted}>
        {t("providerUsage.history.recordCount", {
          defaultValue: "{{count}} records",
          count: records,
        })}
      </Text>
      {view === "hours" ? (
        <HoursOfDay hourly={hourly} error={hourlyError} useCost={useCost} />
      ) : null}
      {shown.map((row) => (
        <ShareRow
          key={row.key}
          name={row.name}
          detail={row.detail}
          value={formatUsageHistoryUsd(row.costUsd)}
          note={`${formatUsageHistoryTokens(row.tokens)} ${tokensShort}`}
          share={peak > 0 ? valueOf(row) / peak : 0}
        />
      ))}
      {hidden > 0 ? (
        <Button
          variant="ghost"
          size="sm"
          onPress={onShowAll}
          style={styles.showMore}
          testID="usage-history-show-more"
        >
          {t("providerUsage.history.showMore", {
            defaultValue: "Show {{count}} more",
            count: hidden,
          })}
        </Button>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: {
    padding: theme.spacing[3],
    gap: theme.spacing[3],
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  sectionTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  muted: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  errorText: {
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.sm,
  },
  chartBars: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 2,
    height: 94,
  },
  chartColumn: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    justifyContent: "flex-end",
    gap: theme.spacing[1],
  },
  chartBar: {
    width: "100%",
    maxWidth: 22,
    borderRadius: 2,
    backgroundColor: theme.colors.accent,
    opacity: 0.75,
  },
  chartLabel: {
    color: theme.colors.foregroundMuted,
    fontSize: 10,
  },
  row: {
    gap: theme.spacing[1],
    paddingTop: theme.spacing[2],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  rowTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  rowText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  rowName: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  rowNumbers: {
    alignItems: "flex-end",
    gap: 2,
  },
  rowValue: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  shareTrack: {
    height: 3,
    borderRadius: 2,
    backgroundColor: theme.colors.surface3,
    overflow: "hidden",
  },
  shareFill: {
    height: "100%",
    backgroundColor: theme.colors.accent,
    opacity: 0.75,
  },
  showMore: {
    alignSelf: "flex-start",
  },
}));
