import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import CloudOff from "lucide-react-native/icons/cloud-off";
import Download from "lucide-react-native/icons/download";
import Lock from "lucide-react-native/icons/lock";
import MonitorX from "lucide-react-native/icons/monitor-x";
import TimerOff from "lucide-react-native/icons/timer-off";
import TriangleAlert from "lucide-react-native/icons/triangle-alert";
import Unplug from "lucide-react-native/icons/unplug";
import UserX from "lucide-react-native/icons/user-x";
import type { LucideIcon } from "lucide-react-native";
import { Button } from "@/components/ui/button";
import type { ViewerRecoveryKind, ViewerRecoveryState } from "./viewer-recovery-model";

export interface ViewerRecoveryNoticeProps {
  state: ViewerRecoveryState;
  /** The actual model error text (already code-prefixed and user-safe), if any. */
  errorText?: string | null;
  busy?: boolean;
  /** Only offered for an interruption or a launch failure with an exact saved connection. */
  onReconnect?: () => void;
  onBackToApps: () => void;
  /** Only offered where the existing invitation/enrollment route is reachable. */
  onUseInvitation?: () => void;
}

const KIND_ICON: Record<ViewerRecoveryKind, LucideIcon> = {
  interrupted: Unplug,
  revoked: UserX,
  expired: TimerOff,
  access: Lock,
  unsupported: MonitorX,
  unavailable: CloudOff,
  launchFailed: TriangleAlert,
  updateRequired: Download,
  unknown: TriangleAlert,
};

/**
 * The distinct viewer recovery states as a calm centered card: a status icon, a clear
 * heading, plain next-step copy and one primary action with an optional secondary. A
 * temporary interruption or launch failure offers the existing target-scoped reopen; a
 * confirmed revocation, expiry or access loss offers Back to your apps and, where the
 * existing route is reachable, the invitation path. Update-required states only instruct
 * updating Amble — there is no false reconnect button. It starts no reconnect loop of its
 * own and never widens a grant.
 */
export function ViewerRecoveryNotice({
  state,
  errorText,
  busy = false,
  onReconnect,
  onBackToApps,
  onUseInvitation,
}: ViewerRecoveryNoticeProps) {
  const { t } = useTranslation();
  const Icon = KIND_ICON[state.kind];
  const reconnectFirst = Boolean(state.canReconnect && onReconnect);
  const showInvitation = !reconnectFirst && state.showInvitation && Boolean(onUseInvitation);
  const reconnectLabel = busy
    ? t("clientErrors.recovery.reconnecting")
    : state.code === "PREVIEW_APP_STOPPED"
      ? "Start app"
      : t("clientErrors.recovery.reconnect");

  return (
    <View style={styles.card} testID="viewer-recovery">
      <View style={styles.iconCircle}>
        <Icon size={36} color={styles.iconGlyph.color} />
      </View>
      <Text style={styles.heading} testID="viewer-recovery-heading">
        {t(`clientErrors.recovery.${state.kind}Title`)}
      </Text>
      <Text style={styles.body} testID="viewer-recovery-body">
        {t(`clientErrors.recovery.${state.kind}Body`)}
      </Text>
      {errorText ? (
        <Text style={styles.technical} numberOfLines={2} testID="viewer-recovery-detail">
          {errorText}
        </Text>
      ) : null}

      <View style={styles.actions}>
        {reconnectFirst ? (
          <>
            <Button
              variant="default"
              size="md"
              loading={busy}
              onPress={onReconnect}
              testID="viewer-recovery-reconnect"
              style={styles.primary}
            >
              {reconnectLabel}
            </Button>
            <Button
              variant="outline"
              size="md"
              onPress={onBackToApps}
              testID="viewer-recovery-back"
              style={styles.secondary}
            >
              {t("clientErrors.recovery.backToApps")}
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="default"
              size="md"
              onPress={onBackToApps}
              testID="viewer-recovery-back"
              style={styles.primary}
            >
              {t("clientErrors.recovery.backToApps")}
            </Button>
            {showInvitation ? (
              <Button
                variant="outline"
                size="md"
                onPress={onUseInvitation}
                testID="viewer-recovery-invitation"
                style={styles.secondary}
              >
                {t("clientErrors.recovery.useInvitation")}
              </Button>
            ) : null}
          </>
        )}
      </View>

      <View style={styles.footer}>
        <Lock size={14} color={styles.footerGlyph.color} />
        <View style={styles.footerText}>
          <Text style={styles.footerTitle}>{t("clientErrors.recovery.footerTitle")}</Text>
          <Text style={styles.footerBody}>{t("clientErrors.recovery.footerBody")}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    alignSelf: "center",
    width: "100%",
    maxWidth: 360,
    alignItems: "center",
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[8],
    paddingHorizontal: theme.spacing[6],
    borderRadius: theme.borderRadius.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  iconCircle: {
    width: 88,
    height: 88,
    borderRadius: theme.borderRadius.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface3,
    marginBottom: theme.spacing[2],
  },
  iconGlyph: { color: theme.colors.foregroundMuted },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize["2xl"],
    fontWeight: theme.fontWeight.medium,
    textAlign: "center",
  },
  body: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    textAlign: "center",
    // Derive from the font-size token so enlarged text keeps proportional leading.
    lineHeight: Math.round(theme.fontSize.base * 1.5),
  },
  technical: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
  },
  actions: {
    width: "100%",
    gap: theme.spacing[2],
    marginTop: theme.spacing[2],
  },
  primary: { width: "100%" },
  secondary: { width: "100%" },
  footer: {
    flexDirection: "row",
    gap: theme.spacing[2],
    alignItems: "flex-start",
    width: "100%",
    marginTop: theme.spacing[4],
    paddingTop: theme.spacing[3],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  footerGlyph: { color: theme.colors.foregroundMuted },
  footerText: { flex: 1, gap: 2 },
  footerTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  footerBody: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
