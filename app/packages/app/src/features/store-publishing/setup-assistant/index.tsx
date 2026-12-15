import { useCallback, type ReactElement } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { useSessionStore } from "@/stores/session-store";
import { openSetupAssistant } from "./open-setup-assistant";

/** The way into the Publish setup assistant, shown on Publish and Release tools. */
export function SetupAssistantRow({
  serverId,
  workspaceId,
  onOpened,
  view,
}: {
  serverId: string;
  workspaceId?: string;
  onOpened?: () => void;
  /** Where the Publish sheet is: shown for mobile app setup and Release tools only. */
  view: { guide: unknown; reviewOpen: boolean; toolsOpen: boolean; target: string };
}): ReactElement | null {
  const { t } = useTranslation();
  const supported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.publishSetupAssistant === true,
  );
  const open = useCallback(() => {
    if (!workspaceId) return;
    openSetupAssistant({
      serverId,
      workspaceId,
      prompt: t("storePublishTools.assistant.prompt"),
    });
    onOpened?.();
  }, [onOpened, serverId, t, workspaceId]);
  const relevant = !view.guide && !view.reviewOpen && (view.toolsOpen || view.target === "mobile");
  if (!supported || !workspaceId || !relevant) return null;
  return (
    <View style={styles.row} testID="publish-setup-assistant">
      <View style={styles.text}>
        <Text style={styles.title}>{t("storePublishTools.assistant.title")}</Text>
        <Text style={styles.hint}>{t("storePublishTools.assistant.hint")}</Text>
      </View>
      <Button variant="secondary" size="sm" onPress={open} testID="publish-setup-assistant-open">
        {t("storePublishTools.assistant.button")}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    marginHorizontal: theme.spacing[3],
    marginBottom: theme.spacing[3],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
  },
  text: { flex: 1, minWidth: 0 },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
