import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useSessionStore } from "@/stores/session-store";

type State = "idle" | "saving" | "muted" | "failed";

/** "Don't bring this up again" under a reminder or a background look. The host holds the mute. */
export function NudgeMute({
  serverId,
  agentId,
  nudgeId,
}: {
  serverId: string;
  agentId: string;
  nudgeId: string;
}) {
  const { t } = useTranslation();
  const client = useSessionStore((state) => state.sessions[serverId]?.client ?? null);
  const allowed = useSessionStore((state) => {
    const info = state.sessions[serverId]?.serverInfo;
    return (
      info?.features?.botProactivity === true &&
      info.permissions?.includes("daemon.manage") === true
    );
  });
  const [state, setState] = useState<State>("idle");
  const mute = useCallback(() => {
    if (!client) return;
    setState("saving");
    client.botProactivity({ action: "mute", agentId, nudgeId }).then(
      () => setState("muted"),
      () => setState("failed"),
    );
  }, [agentId, client, nudgeId]);

  if (!allowed) return null;
  return (
    <View style={styles.row}>
      {state === "muted" ? (
        <Text style={styles.note}>{t("botsProactivity.muted")}</Text>
      ) : (
        <Button
          variant="ghost"
          size="sm"
          disabled={state === "saving" || !client}
          onPress={mute}
          testID="nudge-mute"
        >
          {t("botsProactivity.mute")}
        </Button>
      )}
      {state === "failed" ? (
        <Text style={styles.note}>{t("botsProactivity.muteFailed")}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: theme.spacing[2] },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
