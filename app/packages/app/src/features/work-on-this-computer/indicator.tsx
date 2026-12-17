import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { getDesktopHost, type DesktopWorkComputerStatus } from "@/desktop/host";
import { useHosts } from "@/runtime/host-runtime";

/**
 * "Running on this computer" with Stop, shown while agents on another computer run
 * requests here. The work itself runs in the desktop main process; this only reflects it.
 */
export function WorkOnThisComputerIndicator() {
  const { t } = useTranslation();
  const bridge = getDesktopHost()?.workOnThisComputer;
  const hosts = useHosts();
  const [statuses, setStatuses] = useState<Record<string, DesktopWorkComputerStatus>>({});

  useEffect(() => {
    if (!bridge) return;
    let cancelled = false;
    const apply = (status: DesktopWorkComputerStatus) => {
      if (cancelled) return;
      setStatuses((previous) => ({ ...previous, [status.serverId]: status }));
    };
    const off = bridge.onStatus(apply);
    for (const host of hosts) {
      void bridge
        .status(host.serverId)
        .then((status) => {
          if (status.active.length > 0 || status.enabled) apply(status);
          return undefined;
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
      off();
    };
  }, [bridge, hosts]);

  if (!bridge) return null;
  const groups = Object.values(statuses)
    .filter((status) => status.active.length > 0)
    .map((status) => ({
      serverId: status.serverId,
      operations: status.active,
    }));
  if (groups.length === 0) return null;

  return (
    <View style={styles.host} pointerEvents="box-none" testID="work-on-this-computer-indicator">
      <View style={styles.card}>
        <Text style={styles.title}>{t("workOnThisComputer.activeTitle")}</Text>
        {groups.map((group) => (
          <View key={group.serverId} style={styles.group}>
            {group.operations.map((operation) => (
              <Text key={operation.operationId} numberOfLines={2} style={styles.line}>
                {t("workOnThisComputer.activeBy", {
                  agent: operation.agentId ?? "An agent",
                  computer: operation.computerLabel,
                })}
                {`: ${operation.summary}`}
              </Text>
            ))}
            <Button
              size="sm"
              variant="outline"
              onPress={() => {
                void bridge.stop(group.serverId).catch(() => {});
              }}
              accessibilityLabel={t("workOnThisComputer.stop")}
              testID={`work-on-this-computer-indicator-stop-${group.serverId}`}
            >
              {t("workOnThisComputer.stop")}
            </Button>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  host: {
    position: "absolute",
    right: theme.spacing[4],
    bottom: theme.spacing[4],
    zIndex: 1000,
    maxWidth: "90%",
  },
  card: {
    width: 340,
    maxWidth: "100%",
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
  },
  group: {
    gap: theme.spacing[2],
    alignItems: "flex-start",
  },
  line: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
