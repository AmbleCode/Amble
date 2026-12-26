import { useCallback, useMemo, useState, type ComponentType } from "react";
import { ScrollView, Text, View } from "react-native";
import AppWindow from "lucide-react-native/icons/app-window";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Clock from "lucide-react-native/icons/clock";
import Lock from "lucide-react-native/icons/lock";
import Play from "lucide-react-native/icons/play";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import TriangleAlert from "lucide-react-native/icons/triangle-alert";
import WifiOff from "lucide-react-native/icons/wifi-off";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { CONTROL_HEIGHTS } from "@/components/ui/control-geometry";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { areInAppSubscriptionsEnabled } from "@/features/account-billing/subscriptions/availability/index";

type Icon = ComponentType<{ color: string; size: number }>;
type Badge = "offline" | "locked" | "expired" | "alert";
type Tone = "neutral" | "warning" | "danger";

interface StatusCopy {
  title: string;
  body: string;
  action: string;
  actionIcon?: Icon;
  badge?: Badge;
  tone: Tone;
  /**
   * Whether retrying is the expected way forward. When something else has to change first
   * (an invitation, a plan, a host update), the retry stays available but quieter.
   */
  primary: boolean;
  /** A normal state, not a failure: no diagnostic code is shown. */
  normal?: boolean;
}

const copy: Record<string, StatusCopy> = {
  PREVIEW_APP_STOPPED: {
    title: "App stopped",
    body: "Start it again when you’re ready.",
    action: "Start app",
    actionIcon: Play,
    tone: "neutral",
    primary: true,
    normal: true,
  },
  PREVIEW_DISCONNECTED: {
    title: "Connection lost",
    body: "Amble couldn’t open a connection to the host computer. If you’re on the same network, check that Amble is running on it and that a firewall isn’t blocking Amble. If you’re away from it, remote access needs the computer online and a paid plan. Then reconnect.",
    action: "Reconnect",
    actionIcon: RefreshCw,
    badge: "offline",
    tone: "warning",
    primary: true,
  },
  PREVIEW_SESSION_EXPIRED: {
    title: "Session expired",
    body: "This viewing session ended. Open a new one to keep using the app.",
    action: "Open again",
    badge: "expired",
    tone: "neutral",
    primary: true,
  },
  PREVIEW_ACCESS_DENIED: {
    title: "Access denied",
    body: "This device can’t open the app. Ask the host to review your project access.",
    action: "Try again",
    badge: "locked",
    tone: "danger",
    primary: false,
  },
  PREVIEW_ACCESS_REVOKED: {
    title: "Access removed",
    body: "The host removed your access. Ask the host to share the project again.",
    action: "Try again",
    badge: "locked",
    tone: "danger",
    primary: false,
  },
  PREVIEW_PAID_REQUIRED: {
    title: "Host preview limit",
    body: "Remote viewing is unavailable. Check the host connection and sign-in. Remote viewing off the local network is available on Amble Premium and above; the local network still works.",
    action: "Try again",
    badge: "locked",
    tone: "warning",
    primary: false,
  },
  PREVIEW_REMOTE_AUTHORITY_UNAVAILABLE: {
    title: "Pair with the host computer",
    body: "App preview needs its own encrypted pairing, and this device has none for the host. Remote SSH or a direct connection doesn’t create one. With both computers signed in to your account, you can pair from this screen. Otherwise choose Pair a device with Full Access on the host, which replaces the saved connection here.",
    action: "Try again",
    badge: "locked",
    tone: "warning",
    primary: false,
  },
  PREVIEW_FULL_ACCESS_REQUIRED: {
    title: "Full Access needed",
    body: "This device is paired as a Viewer, which can’t open a project preview. On the host, choose Pair a device with Full Access, then pair again.",
    action: "Try again",
    badge: "locked",
    tone: "warning",
    primary: false,
  },
  PREVIEW_PAIRING_REFUSED: {
    title: "Pair again",
    body: "The host didn’t accept this device’s saved pairing. It may have been removed there. On the host, choose Pair a device with Full Access, then pair again.",
    action: "Try again",
    badge: "locked",
    tone: "warning",
    primary: false,
  },
  PREVIEW_STOP_FAILED: {
    title: "Couldn’t stop the app",
    body: "The host couldn’t stop this app. Check its status again.",
    action: "Check again",
    badge: "alert",
    tone: "danger",
    primary: true,
  },
  PREVIEW_CLOSE_UNAVAILABLE: {
    title: "Couldn’t close the session",
    body: "Try again to finish closing the previous viewing session.",
    action: "Try again",
    badge: "alert",
    tone: "warning",
    primary: true,
  },
  PREVIEW_CLIENT_UNAVAILABLE: {
    title: "Preview unavailable here",
    body: "Private app viewing isn’t available in this viewer. Reload Amble, or open the project in the Amble desktop or Android app.",
    action: "Try again",
    badge: "alert",
    tone: "warning",
    primary: false,
  },
  PREVIEW_ACCESS_UNAVAILABLE: {
    title: "Preview unavailable",
    body: "The host computer can't show app previews in the browser right now. Check it and try again.",
    action: "Try again",
    badge: "alert",
    tone: "warning",
    primary: false,
  },
  PREVIEW_POPUP_BLOCKED: {
    title: "Sign-in window blocked",
    body: "The app opened a sign-in window this viewer can’t display. Open the app in the Amble desktop or Android app to finish signing in.",
    action: "Try again",
    badge: "alert",
    tone: "warning",
    primary: false,
  },
};

function describe(code: string, message: string): StatusCopy {
  if (code === "PREVIEW_PAID_REQUIRED" && !areInAppSubscriptionsEnabled())
    return {
      ...copy.PREVIEW_PAID_REQUIRED!,
      body: "Remote viewing is unavailable. Check the computer’s connection, sign-in and remaining allowance, or connect over the local network.",
    };
  return (
    copy[code] ?? {
      title: "Couldn’t open the app",
      body: message || "Something went wrong while opening the app.",
      action: "Try again",
      badge: "alert",
      tone: "danger",
      primary: true,
    }
  );
}

const ThemedAppWindow = withUnistyles(AppWindow);
const badgeIcons = {
  offline: withUnistyles(WifiOff),
  locked: withUnistyles(Lock),
  expired: withUnistyles(Clock),
  alert: withUnistyles(TriangleAlert),
} satisfies Record<Badge, unknown>;
const ThemedSpinner = withUnistyles(LoadingSpinner);
const mutedMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const toneMappings: Record<Tone, (theme: Theme) => { color: string }> = {
  neutral: mutedMapping,
  warning: (theme) => ({ color: theme.colors.statusWarning }),
  danger: (theme) => ({ color: theme.colors.statusDanger }),
};

/**
 * The app window mark, with a small corner badge naming what went wrong. Decorative:
 * the heading carries the meaning, so color is never the only signal.
 */
function Mark({ badge, tone }: { badge?: Badge; tone: Tone }) {
  const ThemedBadge = badge ? badgeIcons[badge] : null;
  return (
    <View style={styles.mark} accessible={false} aria-hidden>
      <ThemedAppWindow size={ICON_SIZE.lg} uniProps={mutedMapping} />
      {ThemedBadge ? (
        <View style={styles.badge} testID="remote-studio-status-badge">
          <ThemedBadge size={ICON_SIZE.sm} uniProps={toneMappings[tone]} />
        </View>
      ) : null}
    </View>
  );
}

type Allowance = NonNullable<Parameters<typeof RemoteStudioStatus>[0]["allowance"]>;

/** The spinner while opening, otherwise Upgrade (only when it can help) and the retry. */
function StatusAction({
  loading,
  status,
  allowance,
  onRetry,
  onPairComputer,
  onPairWithAccount,
}: {
  loading: boolean;
  status: StatusCopy;
  onPairWithAccount?: () => void;
  allowance?: Allowance | null;
  onRetry?: () => void;
  onPairComputer?: () => void;
}) {
  if (loading) return <ThemedSpinner size="small" uniProps={mutedMapping} />;
  const onUpgrade = allowance?.onUpgrade;
  if (!onRetry && !onUpgrade && !onPairComputer) return null;
  return (
    <>
      {onPairWithAccount ? (
        <Button
          variant="default"
          onPress={onPairWithAccount}
          style={styles.action}
          testID="remote-studio-pair-account"
        >
          Pair with your account
        </Button>
      ) : null}
      {onPairComputer ? (
        <Button
          variant={onPairWithAccount ? "secondary" : "default"}
          onPress={onPairComputer}
          style={styles.action}
          testID="remote-studio-pair"
        >
          Pair computer
        </Button>
      ) : null}
      {onUpgrade ? (
        <Button
          variant="default"
          onPress={onUpgrade}
          style={styles.action}
          testID="remote-studio-upgrade"
        >
          {allowance?.upgradeLabel}
        </Button>
      ) : null}
      {onRetry ? (
        <Button
          variant={status.primary && !onUpgrade ? "default" : "secondary"}
          leftIcon={status.actionIcon}
          onPress={onRetry}
          style={styles.action}
          testID="remote-studio-retry"
        >
          {status.action}
        </Button>
      ) : null}
    </>
  );
}

/**
 * The private Studio pane when no app is showing: opening, stopped, disconnected, or
 * failed. The caller owns the viewer lifecycle and the sanitized diagnostic code; this
 * surface only presents it. `onRetry` is shown whenever the caller provides it, and
 * pressing it does exactly what the caller does — the copy never promises an automatic
 * retry, a saved state or a stopped agent.
 */
export function RemoteStudioStatus({
  loading,
  code,
  message,
  loadingMessage = "Connecting to the host computer.",
  onRetry,
  onPairComputer,
  accountPairing,
  allowance,
  testID = "remote-studio-status",
}: {
  loading: boolean;
  /** Sanitized `PREVIEW_*` diagnostic code. Ignored while loading. */
  code: string;
  /** Caller guidance; the body for unknown codes and kept in Details when it differs. */
  message: string;
  loadingMessage?: string;
  onRetry?: () => void;
  /** Opens the host-approved pairing flow. Set only when a new pairing is what fixes this. */
  onPairComputer?: () => void;
  /** Set when the account can pair this device with the host directly, from this screen. */
  accountPairing?: { failure: string | null; pair(): void } | null;
  /**
   * Replaces the title and body when the Free remote viewing allowance is why the host
   * refused. `onUpgrade` is set only when this device's account owns that allowance.
   */
  allowance?: {
    title: string;
    body: string;
    upgradeLabel: string;
    onUpgrade?: () => void;
  } | null;
  testID?: string;
}) {
  // Details collapse again whenever a different failure arrives.
  const [detailsFor, setDetailsFor] = useState<string | null>(null);
  const accountOffered = !!accountPairing;
  const accountFailure = accountPairing?.failure;
  const status = useMemo(() => {
    let described = describe(code, message);
    if (accountOffered)
      described = {
        ...described,
        body:
          accountFailure ??
          "You reach this computer another way, such as over Remote SSH, and app preview needs its own pairing. It’s on your account, so this device can pair with it directly. Your current connection stays.",
      };
    return allowance
      ? { ...described, title: allowance.title, body: allowance.body, badge: "locked" as const }
      : described;
  }, [code, message, allowance, accountOffered, accountFailure]);
  const showDetails = !loading && !status.normal && code.length > 0;
  const detailsOpen = showDetails && detailsFor === code;
  let extraMessage = message && message !== status.body ? message : "";
  if (code === "PREVIEW_PAID_REQUIRED" && !areInAppSubscriptionsEnabled()) extraMessage = "";
  const title = loading ? "Opening app…" : status.title;
  const body = loading ? loadingMessage : status.body;
  const toggleDetails = useCallback(
    () => setDetailsFor((current) => (current === code ? null : code)),
    [code],
  );
  const detailsState = useMemo(() => ({ expanded: detailsOpen }), [detailsOpen]);
  const action = (
    <StatusAction
      loading={loading}
      status={status}
      allowance={allowance}
      onRetry={onRetry}
      onPairComputer={onPairComputer}
      onPairWithAccount={accountPairing?.pair}
    />
  );
  return (
    <View style={styles.root} testID={testID} aria-busy={loading}>
      <ScrollView style={styles.root} contentContainerStyle={styles.scroll}>
        <View style={styles.column}>
          <Mark badge={loading ? undefined : status.badge} tone={status.tone} />
          <View style={styles.copy} accessibilityLiveRegion="polite">
            <Text style={styles.title} accessibilityRole="header" testID="remote-studio-heading">
              {title}
            </Text>
            <Text style={styles.body}>{body}</Text>
          </View>
          {/* The spinner holds the action's box so the layout does not move when it resolves. */}
          <View style={styles.actionSlot}>{action}</View>
          {showDetails ? (
            <View style={styles.details}>
              <Button
                variant="ghost"
                size="md"
                leftIcon={detailsOpen ? ChevronDown : ChevronRight}
                accessibilityState={detailsState}
                onPress={toggleDetails}
                testID="remote-studio-details"
              >
                Details
              </Button>
              {detailsOpen ? (
                <View style={styles.detailsCard} testID="remote-studio-details-content">
                  {extraMessage ? (
                    <Text selectable style={styles.detailText}>
                      {extraMessage}
                    </Text>
                  ) : null}
                  <Text style={styles.detailText}>Error code, for support:</Text>
                  <Text selectable style={styles.code}>
                    {code}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minHeight: 0, width: "100%" },
  scroll: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.spacing[6],
    paddingVertical: theme.spacing[8],
  },
  column: {
    width: "100%",
    maxWidth: 360,
    alignItems: "center",
  },
  mark: {
    width: theme.spacing[12],
    height: theme.spacing[12],
    borderRadius: theme.borderRadius.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: theme.spacing[4],
  },
  badge: {
    position: "absolute",
    right: -theme.spacing[1.5],
    bottom: -theme.spacing[1.5],
    width: theme.spacing[6],
    height: theme.spacing[6],
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
    alignItems: "center",
    justifyContent: "center",
  },
  copy: {
    width: "100%",
    alignItems: "center",
    gap: theme.spacing[1.5],
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.medium,
    textAlign: "center",
  },
  body: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    lineHeight: Math.round(theme.fontSize.base * 1.45),
    textAlign: "center",
  },
  actionSlot: {
    minHeight: CONTROL_HEIGHTS.md,
    gap: theme.spacing[2],
    marginTop: theme.spacing[6],
    alignItems: "center",
    justifyContent: "center",
  },
  action: { minWidth: theme.spacing[32] },
  details: {
    width: "100%",
    alignItems: "center",
    gap: theme.spacing[2],
    marginTop: theme.spacing[4],
  },
  detailsCard: {
    width: "100%",
    gap: theme.spacing[1],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  code: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.code,
  },
  detailText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
