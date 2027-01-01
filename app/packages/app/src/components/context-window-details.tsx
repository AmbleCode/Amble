// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useMemo, type ReactNode } from "react";
import Check from "lucide-react-native/icons/check";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { AgentMetric } from "@getpaseo/protocol/agent-types";
import { AgentUsage, type ComposerUsageTracking } from "@/usage";
import { PromptCacheStatus } from "@/features/prompt-cache";
import { CompactNow } from "@/features/conversations/chat-recap/compact-now";
import { TaskLimits } from "@/features/agent-session/task-usage";
import { formatTokenCount } from "./context-window-meter.utils";
import { MetricsList } from "./metrics-list";

interface ContextWindowDetailsProps {
  serverId?: string;
  agentId?: string;
  context: {
    percentage: number;
    usedTokens: number;
    maxTokens: number;
  } | null;
  sessionCost: string | null;
  /** What the provider reports about the session. A reported cost replaces `sessionCost`. */
  sessionMetrics: AgentMetric[];
  promptCacheWarmUntil?: number;
  /** The hover card and tooltip title themselves; the sheet's header carries the title instead. */
  showTitle: boolean;
  /** Whether the usage cards have a Refresh button; without one they show their freshness. */
  refreshable: boolean;
  tracking?: ComposerUsageTracking;
}

/**
 * What the context window meter opens: how full the window is, what the provider reports about the
 * session, then the usage of the agent's account. The desktop hover card, the native wide tooltip, and the compact sheet all render it.
 */
export function ContextWindowDetails({
  serverId,
  agentId,
  context,
  sessionCost,
  sessionMetrics,
  promptCacheWarmUntil,
  showTitle,
  refreshable,
  tracking,
}: ContextWindowDetailsProps) {
  const { t } = useTranslation();
  const providerReportsCost = sessionMetrics.some(
    (metric) => metric.label.toLowerCase() === "cost",
  );
  const accessibilityValue = useMemo(
    () =>
      context
        ? {
            min: 0,
            max: 100,
            now: Math.max(0, Math.min(100, context.percentage)),
            text: `${t("contextWindow.used", { percentage: context.percentage })}, ${t(
              "contextWindow.tokens",
              {
                used: formatTokenCount(context.usedTokens),
                max: formatTokenCount(context.maxTokens),
              },
            )}`,
          }
        : undefined,
    [context, t],
  );
  return (
    <>
      <ContextTrackingSelection
        tracking={context ? tracking : undefined}
        value={accessibilityValue?.text}
      >
        <View testID="context-window-summary" style={styles.summary}>
          {showTitle ? <Text style={styles.title}>{t("contextWindow.title")}</Text> : null}
          {context ? (
            <>
              <View
                style={styles.progressTrack}
                accessibilityRole="progressbar"
                accessibilityLabel={t("contextWindow.title")}
                accessibilityValue={accessibilityValue}
                aria-valuemin={accessibilityValue?.min}
                aria-valuemax={accessibilityValue?.max}
                aria-valuenow={accessibilityValue?.now}
                aria-valuetext={accessibilityValue?.text}
              >
                <View
                  style={[
                    styles.progressFill,
                    { width: `${Math.max(0, Math.min(100, context.percentage))}%` },
                  ]}
                />
              </View>
              <View style={styles.percentageRow}>
                <View style={styles.percentageLabel}>
                  <Text style={styles.text}>
                    {t("contextWindow.used", { percentage: context.percentage })}
                  </Text>
                  {tracking?.contextSelected ? (
                    <ThemedCheck size={12} uniProps={checkColor} />
                  ) : null}
                </View>
                <Text style={styles.detail} testID="context-window-tokens">
                  {t("contextWindow.tokens", {
                    used: formatTokenCount(context.usedTokens),
                    max: formatTokenCount(context.maxTokens),
                  })}
                </Text>
              </View>
            </>
          ) : (
            <Text style={styles.detail}>{t("contextWindow.noData")}</Text>
          )}
        </View>
      </ContextTrackingSelection>
      <PromptCacheStatus warmUntil={promptCacheWarmUntil} />
      {serverId && agentId ? <CompactNow serverId={serverId} agentId={agentId} /> : null}
      {sessionMetrics.length > 0 ? <MetricsList metrics={sessionMetrics} /> : null}
      {(serverId && agentId) || (sessionCost && !providerReportsCost) ? (
        <View testID="context-window-usage" style={styles.usageSection}>
          {serverId && agentId ? (
            <>
              <Text style={styles.title}>{t("settings.hostSections.usage")}</Text>
              <TaskLimits serverId={serverId} agentId={agentId} />
              <AgentUsage
                serverId={serverId}
                agentId={agentId}
                refreshable={refreshable}
                showDivider={false}
                tracking={tracking}
              />
            </>
          ) : (
            <>
              <Text style={styles.title}>{t("settings.hostSections.usage")}</Text>
              <Text style={styles.detail}>
                {t("contextWindow.sessionCost", { cost: sessionCost })}
              </Text>
            </>
          )}
        </View>
      ) : null}
    </>
  );
}

const ThemedCheck = withUnistyles(Check);
const checkColor = (theme: { colors: { foregroundMuted: string } }) => ({
  color: theme.colors.foregroundMuted,
});

function ContextTrackingSelection({
  tracking,
  children,
  value,
}: {
  tracking?: ComposerUsageTracking;
  children: ReactNode;
  value?: string;
}) {
  const { t } = useTranslation();
  const selectionStyle = useCallback(
    ({ hovered }: { hovered?: boolean }) => [
      styles.selectableSummary,
      (hovered || tracking?.contextSelected) && styles.highlightSummary,
    ],
    [tracking?.contextSelected],
  );
  const selectionState = useMemo(
    () => ({ selected: tracking?.contextSelected }),
    [tracking?.contextSelected],
  );
  if (!tracking) return children;
  return (
    <Pressable
      onPress={tracking.selectContext}
      accessibilityRole="button"
      accessibilityState={selectionState}
      accessibilityLabel={`Track ${t("contextWindow.title")} in composer${value ? `, ${value}` : ""}`}
      aria-pressed={tracking.contextSelected}
      style={selectionStyle}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  progressTrack: {
    height: theme.spacing[1],
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface3,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.foregroundMuted,
  },
  summary: {
    gap: theme.spacing[1.5],
    minWidth: 200,
  },
  percentageRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  percentageLabel: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1.5],
    minWidth: 0,
  },
  selectableSummary: {
    marginHorizontal: -theme.spacing[2],
    padding: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
  },
  highlightSummary: { backgroundColor: theme.colors.interactionHighlight },
  usageSection: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing[2],
    gap: theme.spacing[3],
    minWidth: 0,
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  text: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    lineHeight: theme.fontSize.base * 1.4,
  },
  detail: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.4,
  },
}));
