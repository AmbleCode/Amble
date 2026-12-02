import { useCallback, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { getHostRuntimeStore } from "@/runtime/host-runtime";

/** The caller keys this action by host/workspace so late replies cannot affect another scope. */
export function ClearNotificationsButton({
  serverId,
  workspaceId,
  disabled,
}: {
  serverId: string;
  workspaceId: string;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const clear = useCallback(async () => {
    if (disabled || inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setFailed(false);
    try {
      const snapshot = getHostRuntimeStore().getSnapshot(serverId);
      if (snapshot?.connectionStatus !== "online" || !snapshot.client) {
        throw new Error("HOST_DISCONNECTED");
      }
      // The host clears review indicators for this workspace, preserving unresolved permissions.
      await snapshot.client.clearWorkspaceAttention(workspaceId);
    } catch {
      setFailed(true);
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }, [disabled, serverId, workspaceId]);

  return (
    <View style={styles.action}>
      <Button
        variant="ghost"
        size="sm"
        onPress={clear}
        disabled={disabled}
        loading={pending}
        accessibilityLabel={t("activity.clearNotifications")}
        testID="workspace-attention-clear"
      >
        {t("activity.clearNotifications")}
      </Button>
      {failed ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {t("activity.clearNotificationsFailed")}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  action: { flexShrink: 1, gap: theme.spacing[1], alignItems: "flex-end" },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm, flexShrink: 1 },
}));
