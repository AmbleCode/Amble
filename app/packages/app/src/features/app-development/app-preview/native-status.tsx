import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import AlertTriangle from "lucide-react-native/icons/triangle-alert";
import Check from "lucide-react-native/icons/check";
import CheckCircle2 from "lucide-react-native/icons/circle-check";
import Circle from "lucide-react-native/icons/circle";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import Smartphone from "lucide-react-native/icons/smartphone";
import XCircle from "lucide-react-native/icons/circle-x";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { NativePreviewRequirement } from "@getpaseo/protocol/native-preview-control";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { StatusBadge, type StatusBadgeVariant } from "@/components/ui/status-badge";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import {
  formatElapsed,
  nativeDiagnosticTitle,
  nativePhasePresentation,
  nativeReadinessSummary,
  nativeRequirementPresentation,
  type NativeLaunchHeadline,
  type NativePreviewPhase,
  type ObservedPhase,
  type NativeStatusTone,
} from "./native-status-model";

const ThemedSpinner = withUnistyles(LoadingSpinner, (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
}));
const SuccessIcon = withUnistyles(CheckCircle2, (theme: Theme) => ({
  color: theme.colors.statusSuccess,
}));
const WarningIcon = withUnistyles(AlertTriangle, (theme: Theme) => ({
  color: theme.colors.statusWarning,
}));
const ErrorIcon = withUnistyles(XCircle, (theme: Theme) => ({
  color: theme.colors.statusDanger,
}));
const MutedIcon = withUnistyles(Circle, (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
}));
const StepIcon = withUnistyles(Check, (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
}));
const DeviceIcon = withUnistyles(Smartphone, (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
}));

/** Icon for a status tone; the paired text label always carries the meaning as well. */
export function NativeStatusIcon({ tone }: { tone: NativeStatusTone }) {
  if (tone === "busy") return <ThemedSpinner size="small" />;
  if (tone === "success") return <SuccessIcon size={ICON_SIZE.md} />;
  if (tone === "warning") return <WarningIcon size={ICON_SIZE.md} />;
  if (tone === "error") return <ErrorIcon size={ICON_SIZE.md} />;
  return <MutedIcon size={ICON_SIZE.md} />;
}

function badgeVariant(tone: NativeStatusTone): StatusBadgeVariant {
  if (tone === "success" || tone === "warning" || tone === "error") return tone;
  return "muted";
}

export function NativePhaseBadge({ phase }: { phase: NativePreviewPhase }) {
  const presentation = nativePhasePresentation(phase);
  return <StatusBadge label={presentation.label} variant={badgeVariant(presentation.tone)} />;
}

export function NativeLaunchHeader({
  headline,
  phase,
}: {
  headline: NativeLaunchHeadline;
  /** The last host phase, shown only when it adds information (stopped or failed). */
  phase?: NativePreviewPhase;
}) {
  return (
    <View style={styles.header}>
      <View style={styles.deviceTile} accessible={false}>
        <DeviceIcon size={ICON_SIZE.lg} />
      </View>
      <View style={styles.headerCopy}>
        <View style={styles.headerTitleRow}>
          <Text accessibilityRole="header" style={styles.headerTitle}>
            {headline.title}
          </Text>
          {phase === "stopped" || phase === "failed" ? <NativePhaseBadge phase={phase} /> : null}
        </View>
        <Text style={styles.muted}>{headline.description}</Text>
      </View>
    </View>
  );
}

/**
 * Live launch status. The current host phase is shown with the phases this client
 * observed before it; nothing is shown for phases the host did not report.
 */
export function NativeLaunchProgress({
  visible: shown,
  phase,
  observed,
  startedAt,
}: {
  visible: boolean;
  phase: NativePreviewPhase;
  observed: readonly ObservedPhase[];
  startedAt: number | null;
}) {
  const panelActive = useRetainedPanelActive();
  const [now, setNow] = useState(Date.now);
  // The elapsed clock ticks only while shown in an active panel.
  const ticking = shown && panelActive && startedAt !== null;
  useEffect(() => {
    if (!ticking) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [ticking]);
  if (!shown) return null;
  const current = nativePhasePresentation(phase);
  const completed = observed.at(-1)?.phase === phase ? observed.slice(0, -1) : observed;
  return (
    <View style={styles.card} testID="native-launch-progress">
      <View style={styles.progressRow}>
        <NativeStatusIcon tone={current.tone} />
        <View style={styles.progressCopy}>
          <Text accessibilityLiveRegion="polite" style={styles.rowTitle}>
            {current.tone === "busy" ? `${current.label}...` : current.label}
          </Text>
          <Text style={styles.muted}>{current.description}</Text>
        </View>
        {startedAt !== null ? (
          <Text
            style={styles.elapsed}
            accessibilityLabel={`Elapsed ${formatElapsed(now - startedAt)}`}
          >
            {formatElapsed(now - startedAt)}
          </Text>
        ) : null}
      </View>
      {completed.length ? (
        <View style={styles.steps}>
          {completed.map((item) => (
            <View key={item.seq} style={styles.step}>
              <StepIcon size={ICON_SIZE.sm} />
              <Text style={styles.muted}>{nativePhasePresentation(item.phase).label}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function NativeReadinessList({
  requirements,
}: {
  requirements: readonly NativePreviewRequirement[];
}) {
  if (!requirements.length) return null;
  const summary = nativeReadinessSummary(requirements);
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionLabel}>Host readiness</Text>
        <StatusBadge label={summary.label} variant={badgeVariant(summary.tone)} />
      </View>
      <View style={styles.card}>
        {requirements.map((item, index) => {
          const presentation = nativeRequirementPresentation(item);
          return (
            <View
              key={item.id}
              style={index === 0 ? styles.requirement : [styles.requirement, styles.rowBorder]}
            >
              <View style={styles.requirementIcon}>
                <NativeStatusIcon tone={presentation.tone} />
              </View>
              <View style={styles.requirementCopy}>
                <Text style={styles.rowTitle}>{item.label}</Text>
                {item.status !== "ready" && item.detail ? (
                  <Text style={styles.muted}>{item.detail}</Text>
                ) : null}
              </View>
              <StatusBadge label={presentation.status} variant={badgeVariant(presentation.tone)} />
            </View>
          );
        })}
      </View>
    </View>
  );
}

const EMPTY_COPY = {
  unavailable: {
    title: "Native preview unavailable",
    description:
      "This host connection does not offer native preview. Reconnect, or update Amble on the host computer.",
  },
  outdated: {
    title: "Update the host for native tabs",
    description:
      "Reconnect to a host that supports independent native previews. This tab and its simulator choice are kept.",
  },
  empty: {
    title: "No native app found",
    description:
      "This workspace has no iOS or Android project. Add a native project, then refresh.",
  },
} as const;
const EMPTY_REASON_COPY = {
  "no-project": EMPTY_COPY.empty,
  "no-mac": {
    title: "Connect a Mac for iOS",
    description:
      "This workspace has an iOS project. Connect a Mac with Xcode and a simulator to build it, then refresh.",
  },
  "no-device": {
    title: "No simulator or emulator available",
    description:
      "Amble found no iOS Simulator or Android emulator on the connected computers. Install or start one, then refresh.",
  },
} as const;

/**
 * Full Native view when there is nothing to launch. Companion panels render nothing
 * instead, so the Script start state keeps the pane.
 */
export function NativeEmptyState({
  kind,
  reason = "no-project",
  onRefresh,
}: {
  kind: keyof typeof EMPTY_COPY;
  reason?: keyof typeof EMPTY_REASON_COPY;
  /** Inspects the host again; offered only where a new inspection can change the result. */
  onRefresh?: () => void;
}) {
  const copy = kind === "empty" ? EMPTY_REASON_COPY[reason] : EMPTY_COPY[kind];
  return (
    <View style={styles.empty} testID={`native-preview-${kind}`}>
      <View style={styles.deviceTile} accessible={false}>
        <DeviceIcon size={ICON_SIZE.lg} />
      </View>
      <Text accessibilityRole="header" style={styles.headerTitle}>
        {copy.title}
      </Text>
      <Text style={[styles.muted, styles.emptyText]}>{copy.description}</Text>
      {onRefresh ? (
        <Button
          variant="outline"
          leftIcon={RefreshCw}
          accessibilityLabel="Refresh"
          onPress={onRefresh}
        >
          Refresh
        </Button>
      ) : null}
    </View>
  );
}

/** Renders a sanitized `CODE · remediation` diagnostic. Raw host errors never reach here. */
/** How many of the build's own errors the failure card quotes; the rest are in the issue list. */
const QUOTED_ERRORS = 3;

export function NativePreviewFailure({
  diagnostic,
  issues,
}: {
  diagnostic: string | undefined;
  issues?: readonly { severity: string; message: string }[];
}) {
  if (!diagnostic) return null;
  const [code = diagnostic, message] = diagnostic.split(" · ");
  // What the build itself said beats a general "check the setup".
  const errors = code.includes("BUILD")
    ? [...new Set(issues?.filter((issue) => issue.severity === "error").map((i) => i.message))]
    : [];
  return (
    <Alert
      variant="error"
      title={nativeDiagnosticTitle(code)}
      description={
        <>
          {errors.slice(0, QUOTED_ERRORS).map((error) => (
            <Text key={error} selectable style={styles.muted}>
              {error}
            </Text>
          ))}
          {message && !errors.length ? <Text style={styles.muted}>{message}</Text> : null}
          <Text selectable style={styles.code}>
            {code}
          </Text>
        </>
      }
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[3],
  },
  deviceTile: {
    width: 40,
    height: 40,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface2,
    alignItems: "center",
    justifyContent: "center",
  },
  headerCopy: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  headerTitleRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  headerTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.medium,
    flexShrink: 1,
  },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  rowTitle: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  card: {
    backgroundColor: theme.colors.surface1,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: "hidden",
  },
  rowBorder: { borderTopWidth: 1, borderTopColor: theme.colors.border },
  progressRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[4],
  },
  progressCopy: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  elapsed: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontVariant: ["tabular-nums"],
  },
  steps: {
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[4],
    paddingBottom: theme.spacing[4],
  },
  step: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  section: { gap: theme.spacing[2] },
  sectionHeader: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    marginLeft: theme.spacing[1],
  },
  sectionLabel: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  requirement: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
  },
  requirementIcon: { width: ICON_SIZE.md, alignItems: "center" },
  requirementCopy: { flex: 1, minWidth: 120, gap: theme.spacing[1] },
  empty: {
    flexGrow: 1,
    width: "100%",
    minWidth: 0,
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[8],
  },
  emptyText: { textAlign: "center", width: "100%", maxWidth: 360 },
  code: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.code,
  },
}));
