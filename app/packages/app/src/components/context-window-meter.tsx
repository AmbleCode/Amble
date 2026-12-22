// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Modified by Amble: retain composable context indicators and details alongside the usage surfaces.
import { useCallback, useMemo, useState } from "react";
import { Keyboard, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isNative, isWeb } from "@/constants/platform";
import { usePointerCapabilities } from "@/hooks/pointer-capabilities";
import type { AgentMetric } from "@getpaseo/protocol/agent-types";
import type { ToolbarRing } from "@/components/ui/control-geometry";
import { useHostReportsUsage, type ComposerUsageTracking } from "@/usage";
import type { ComposerIndicatorMode } from "@/hooks/use-settings";
import { FONT_SIZE, SPACING, type Theme } from "@/styles/theme";
import { ContextWindowDetails } from "./context-window-details";
import { DetailsSheet } from "./details-sheet";
import { formatContextPercentage } from "./context-window-meter.utils";

export interface ContextWindowMeterProps {
  serverId?: string;
  agentId?: string;
  presentation?: "standalone" | "indicator" | "details";
  pending?: boolean;
  maxTokens: number | null;
  usedTokens: number | null;
  totalCostUsd?: number | null;
  /** What the provider reports about the session, shown in the details. */
  sessionMetrics?: AgentMetric[];
  /** When the chat's prompt cache expires; omitted when unknown or turned off. */
  promptCacheWarmUntil?: number;
  showPercentage?: boolean;
  /** Optional glyph envelope for icon-toolbar alignment. */
  glyphSize?: number;
  /** The ring box an icon toolbar supplies; sizes the ring like `glyphSize`. */
  toolbarRing?: ToolbarRing;
  /** A host-resolved account allowance can supply the number inside the context ring. */
  accountUsage?: { percentage: number | null; accessibilityLabel: string };
  indicatorMode?: ComposerIndicatorMode;
  tracking?: ComposerUsageTracking;
}

const EMPTY_METRICS: AgentMetric[] = [];
const SVG_SIZE = 14;
const USAGE_POPOVER_WIDTH = 300;
const COMPACT_SVG_SIZE = 12;
const COMPACT_RADIUS = 5;
const STROKE_WIDTH = 2;
const COMPACT_STROKE_WIDTH = 1.75;

function isValidMaxTokens(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function isValidUsedTokens(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

function getUsagePercentage(maxTokens: number | null, usedTokens: number | null): number | null {
  if (
    maxTokens === null ||
    usedTokens === null ||
    !isValidMaxTokens(maxTokens) ||
    !isValidUsedTokens(usedTokens)
  ) {
    return null;
  }
  return (usedTokens / maxTokens) * 100;
}

function clampPercentage(value: number): number {
  return Math.max(0, Math.min(100, value));
}

function formatSessionCost(value: number | null | undefined): string | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  if (value < 0.01) {
    return `$${value.toFixed(4)}`;
  }
  return `$${value.toFixed(2)}`;
}

function getProgressColor(percentage: number, theme: Theme): string {
  if (percentage > 90) {
    return theme.colors.destructive;
  }
  if (percentage >= 70) {
    return theme.colors.palette.amber[500];
  }
  return theme.colors.foregroundMuted;
}

function getMeterGeometry(showPercentage: boolean, glyphSize?: number) {
  if (showPercentage) {
    return {
      svgSize: COMPACT_SVG_SIZE,
      radius: COMPACT_RADIUS,
      strokeWidth: COMPACT_STROKE_WIDTH,
      containerStyle: styles.containerWithLabel,
    };
  }
  const resolvedSize = glyphSize ?? SVG_SIZE;
  const resolvedStrokeWidth = glyphSize ? 2 : STROKE_WIDTH;
  return {
    svgSize: resolvedSize,
    radius: (resolvedSize - resolvedStrokeWidth) / 2,
    strokeWidth: resolvedStrokeWidth,
    containerStyle: styles.container,
  };
}

// Wrap the whole SVG: withUnistyles adds a div on web, which cannot sit inside an SVG.
const ContextWindowRing = withUnistyles(function ContextWindowRing({
  size,
  radius,
  strokeWidth,
  percentage,
  trackColor,
  progressColor,
}: {
  size: number;
  radius: number;
  strokeWidth: number;
  percentage: number | null;
  trackColor: string;
  progressColor: string;
}) {
  const center = size / 2;
  const circumference = 2 * Math.PI * radius;
  return (
    <Svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      {...(isNative
        ? {
            accessibilityElementsHidden: true,
            importantForAccessibility: "no-hide-descendants" as const,
          }
        : { "aria-hidden": true })}
    >
      <Circle
        cx={center}
        cy={center}
        r={radius}
        fill="none"
        stroke={trackColor}
        strokeWidth={strokeWidth}
      />
      {percentage !== null ? (
        <Circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={progressColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference - (clampPercentage(percentage) / 100) * circumference}
          // SVG strokes start at three o'clock; the ring reads clockwise from twelve.
          transform={`rotate(-90 ${center} ${center})`}
        />
      ) : null}
    </Svg>
  );
});

function getAccountProgressColor(percentage: number, theme: Theme): string {
  if (percentage > 90) return theme.colors.statusDanger;
  if (percentage >= 70) return theme.colors.statusWarning;
  return theme.colors.statusSuccess;
}

function getIndicatorAccessibilityLabel(
  mode: ComposerIndicatorMode,
  contextLabel: string,
  accountUsage: ContextWindowMeterProps["accountUsage"],
): string {
  if (!accountUsage || mode === "context") return contextLabel;
  if (mode === "usage") return accountUsage.accessibilityLabel;
  return `${contextLabel}. ${accountUsage.accessibilityLabel}`;
}

function hasIndicatorData(
  contextPercentage: number | null,
  pending: boolean,
  accountUsage: ContextWindowMeterProps["accountUsage"],
): boolean {
  return contextPercentage !== null || pending || Boolean(accountUsage);
}

function MeterPercentageLabel({
  accountUsage,
  showPercentage,
  percentage,
}: Pick<ContextWindowMeterProps, "accountUsage" | "showPercentage"> & {
  percentage: number | null;
}) {
  const { i18n } = useTranslation();
  if (accountUsage) {
    return (
      <View pointerEvents="none" style={styles.insideLabel}>
        <Text style={styles.accountPercentageLabel}>
          {percentage === null ? "—" : formatContextPercentage(percentage, i18n.resolvedLanguage)}
        </Text>
      </View>
    );
  }
  if (!showPercentage || percentage === null) return null;
  return (
    <Text style={styles.percentageLabel}>
      {formatContextPercentage(percentage, i18n.resolvedLanguage)}
    </Text>
  );
}

function useMeterIndicator({
  accountUsage,
  indicatorMode,
  showPercentage = false,
  glyphSize,
  percentage,
  compact,
}: Pick<
  ContextWindowMeterProps,
  "accountUsage" | "indicatorMode" | "showPercentage" | "glyphSize"
> & {
  percentage: number | null;
  compact: boolean;
}) {
  const accountSize = SPACING[8];
  const geometry = getMeterGeometry(
    accountUsage ? false : showPercentage,
    accountUsage ? accountSize : glyphSize,
  );
  const tracksAccountUsage = Boolean(accountUsage && indicatorMode === "usage");
  const indicatorPercentage =
    accountUsage && indicatorMode === "usage" ? accountUsage.percentage : percentage;
  const numberPercentage =
    accountUsage && indicatorMode !== "context" ? accountUsage.percentage : percentage;
  const meterColors = useCallback(
    (ringTheme: Theme) => ({
      progressColor: tracksAccountUsage
        ? getAccountProgressColor(indicatorPercentage ?? 0, ringTheme)
        : getProgressColor(indicatorPercentage ?? 0, ringTheme),
      trackColor: ringTheme.colors.surface3,
    }),
    [tracksAccountUsage, indicatorPercentage],
  );
  const containerStyle = accountUsage
    ? [
        styles.container,
        { width: accountSize, height: accountSize },
        compact && styles.compactTrigger,
      ]
    : geometry.containerStyle;
  const ring = (
    <ContextWindowRing
      size={geometry.svgSize}
      radius={geometry.radius}
      strokeWidth={geometry.strokeWidth}
      percentage={indicatorPercentage}
      uniProps={meterColors}
    />
  );
  const percentageLabel = (
    <MeterPercentageLabel
      accountUsage={accountUsage}
      showPercentage={showPercentage}
      percentage={numberPercentage}
    />
  );
  return { containerStyle, ring, percentageLabel };
}

// Compact screens and every touch device open the details in a sheet, which can hold a
// pressable Refresh.
function useDetailsPresentation() {
  const isCompact = useIsCompactFormFactor();
  const { finePointer } = usePointerCapabilities();
  return { isCompact, opensSheet: isCompact || isNative || (isWeb && !finePointer) };
}

export function ContextWindowMeter({
  serverId,
  agentId,
  maxTokens,
  usedTokens,
  totalCostUsd,
  sessionMetrics = EMPTY_METRICS,
  promptCacheWarmUntil,
  showPercentage = false,
  glyphSize: glyphSizeProp,
  toolbarRing,
  accountUsage,
  indicatorMode = "usage",
  tracking,
  pending = false,
  presentation = "standalone",
}: ContextWindowMeterProps) {
  const { t } = useTranslation();
  const glyphSize = glyphSizeProp ?? toolbarRing?.size;
  const { width, height } = useWindowDimensions();
  // Usage cards need a wider popover; without them it keeps the plain tooltip shape.
  const showsUsage = useHostReportsUsage(serverId ?? "");
  const isWide = showsUsage || sessionMetrics.length > 0;
  const popoverWidth = Math.min(USAGE_POPOVER_WIDTH, width - 24);
  const popoverContainerStyle = useMemo(
    () => (isWide ? { width: popoverWidth } : undefined),
    [isWide, popoverWidth],
  );
  const popoverScrollStyle = useMemo(
    () => [styles.popoverScroll, { maxHeight: height * 0.8 }],
    [height],
  );
  const { isCompact, opensSheet } = useDetailsPresentation();
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const openSheet = useCallback(() => {
    if (isNative) Keyboard.dismiss();
    setIsSheetOpen(true);
  }, []);
  const closeSheet = useCallback(() => setIsSheetOpen(false), []);
  const percentage = getUsagePercentage(maxTokens, usedTokens);
  const { containerStyle, ring, percentageLabel } = useMeterIndicator({
    accountUsage,
    indicatorMode,
    showPercentage,
    glyphSize,
    percentage,
    compact: isCompact || isNative,
  });

  const context = useMemo(
    () =>
      percentage !== null && maxTokens !== null && usedTokens !== null
        ? { percentage: Math.round(percentage), maxTokens, usedTokens }
        : null,
    [percentage, maxTokens, usedTokens],
  );
  const formattedSessionCost = formatSessionCost(totalCostUsd);
  const contextAccessibilityLabel = context
    ? t("contextWindow.accessibility", { percentage: context.percentage })
    : t("contextWindow.accessibilityNoData");
  const accessibilityLabel = getIndicatorAccessibilityLabel(
    indicatorMode,
    contextAccessibilityLabel,
    accountUsage,
  );
  const indicatorAvailable = hasIndicatorData(percentage, pending, accountUsage);

  if (presentation === "indicator") {
    if (!indicatorAvailable) return null;
    return (
      <View style={containerStyle}>
        {ring}
        {percentageLabel}
      </View>
    );
  }
  if (presentation === "details") {
    if (!context) return null;
    return (
      <ContextWindowDetails
        context={context}
        sessionCost={formattedSessionCost}
        sessionMetrics={sessionMetrics}
        promptCacheWarmUntil={promptCacheWarmUntil}
        showTitle
        refreshable={false}
        tracking={tracking}
      />
    );
  }
  if (!indicatorAvailable && !showsUsage) return null;

  if (opensSheet) {
    return (
      <>
        <Pressable
          style={containerStyle}
          testID="context-window-meter"
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          onPress={openSheet}
        >
          {ring}
          {percentageLabel}
        </Pressable>
        <DetailsSheet open={isSheetOpen} onClose={closeSheet} title={t("contextWindow.title")}>
          <ContextWindowDetails
            serverId={serverId}
            agentId={agentId}
            context={context}
            sessionCost={formattedSessionCost}
            sessionMetrics={sessionMetrics}
            promptCacheWarmUntil={promptCacheWarmUntil}
            showTitle={false}
            refreshable
            tracking={tracking}
          />
        </DetailsSheet>
      </>
    );
  }

  const popoverStyle = isWide ? styles.usagePopover : styles.plainPopover;

  return (
    <HoverCard>
      <HoverCardTrigger focusable accessibilityLabel={accessibilityLabel}>
        <View
          style={containerStyle}
          testID="context-window-meter"
          accessibilityRole="image"
          accessibilityLabel={accessibilityLabel}
        >
          {ring}
          {percentageLabel}
        </View>
      </HoverCardTrigger>
      <HoverCardContent
        placement="top"
        offset={8}
        role="dialog"
        accessibilityLabel={t("contextWindow.title")}
        testID="context-window-details"
        style={popoverContainerStyle}
      >
        <ScrollView
          testID="context-window-details-scroll"
          style={popoverScrollStyle}
          keyboardShouldPersistTaps="handled"
        >
          <View style={popoverStyle}>
            <ContextWindowDetails
              serverId={serverId}
              agentId={agentId}
              context={context}
              sessionCost={formattedSessionCost}
              sessionMetrics={sessionMetrics}
              promptCacheWarmUntil={promptCacheWarmUntil}
              showTitle
              refreshable
              tracking={tracking}
            />
          </View>
        </ScrollView>
      </HoverCardContent>
    </HoverCard>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    width: 28,
    height: 28,
    borderRadius: theme.borderRadius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  containerWithLabel: {
    height: 28,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[1],
    borderRadius: theme.borderRadius.full,
  },
  percentageLabel: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.normal,
  },
  compactTrigger: {
    minWidth: 44,
    minHeight: 44,
  },
  insideLabel: {
    position: "absolute",
    inset: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  accountPercentageLabel: {
    color: theme.colors.foreground,
    // The compact glyph keeps small text; the details retain the saved text size.
    fontSize: Math.min(theme.fontSize.sm, FONT_SIZE.sm),
    fontWeight: theme.fontWeight.normal,
    fontVariant: ["tabular-nums"],
  },
  // Plain details use a small inset; account usage cards have their own content density.
  popoverScroll: { flexGrow: 0 },
  plainPopover: { paddingVertical: theme.spacing[1], paddingHorizontal: theme.spacing[2] },
  usagePopover: { padding: theme.spacing[3], gap: theme.spacing[3] },
}));
