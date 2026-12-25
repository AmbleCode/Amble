import { useCallback } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { StreamDesktopAvailability } from "@getpaseo/protocol/whole-desktop";
import { Button } from "@/components/ui/button";
import type { DesktopSource } from "../source-chooser";
import { decideSessionOffer } from "./session-offer";
import { useResumeIntent } from "./use-resume-intent";
import { useWakeConnect } from "./use-wake-connect";
import { wakePhaseText } from "./wake-text";

/**
 * Sits above the screen chooser. Offline with a wake route: "Wake this computer". Connected with a
 * remembered or linked screen: one tap to open it. Neither starts a session on its own.
 */
export function DesktopSessionPrompts({
  serverId,
  connected,
  availability,
  linkedScreenId,
  onOpen,
}: {
  serverId: string;
  connected: boolean;
  availability: StreamDesktopAvailability | null;
  linkedScreenId?: string;
  onOpen(source: DesktopSource): void;
}) {
  const { t } = useTranslation();
  const wake = useWakeConnect(serverId, connected);
  const resume = useResumeIntent(serverId);
  const offer = decideSessionOffer({ connected, availability, linkedScreenId, resume });
  const open = useCallback(() => {
    if (offer) onOpen({ kind: "screen", id: offer.screenId });
  }, [offer, onOpen]);
  const status = wakePhaseText(wake.phase, (key) => t(key));
  if (!connected && (wake.configured || status)) {
    return (
      <View style={styles.row} testID="remote-desktop-wake">
        <View style={styles.text}>
          <Text style={styles.title}>{t("remoteDesktopSession.wake.hint")}</Text>
          {status ? (
            <Text style={styles.status} accessibilityLiveRegion="polite">
              {status}
            </Text>
          ) : null}
        </View>
        {wake.configured ? (
          <Button
            size="sm"
            variant="outline"
            disabled={wake.busy}
            onPress={wake.start}
            testID="remote-desktop-wake-action"
          >
            {t("remoteDesktopSession.wake.action")}
          </Button>
        ) : null}
      </View>
    );
  }
  if (!offer) return null;
  return (
    <View style={styles.row} testID="remote-desktop-offer">
      <View style={styles.text}>
        <Text style={styles.title}>{offer.screenLabel}</Text>
        <Text style={styles.status}>
          {t(
            offer.kind === "link"
              ? "remoteDesktopSession.offer.linkHint"
              : "remoteDesktopSession.offer.resumeHint",
          )}
        </Text>
      </View>
      <Button size="sm" onPress={open} testID="remote-desktop-offer-action">
        {t(
          offer.kind === "link"
            ? "remoteDesktopSession.offer.open"
            : "remoteDesktopSession.offer.resume",
        )}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[3],
    backgroundColor: theme.colors.surface0,
  },
  text: { flex: 1, minWidth: 160, gap: theme.spacing[1] },
  title: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
  },
  status: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
}));
