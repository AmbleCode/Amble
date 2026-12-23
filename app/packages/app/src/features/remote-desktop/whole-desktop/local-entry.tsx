import { useCallback } from "react";
import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { useHostChooser } from "@/hosts/host-chooser";
import { decideRemoteDesktopEntry } from "./entry-state";
import { RemoteDesktopScreen } from "./screen";
import type { AutoOpenTarget } from "./use-auto-open";
import { getRemoteDesktopHandoff } from "./handoff";

/** Computer screens and saved streamable apps share the same entry on every host. */
export function DesktopSurfaceEntry({
  serverId,
  autoOpen,
  panelInstanceId,
  embedded = false,
  watchAgentId,
  linkedScreenId,
}: {
  serverId: string;
  autoOpen?: AutoOpenTarget;
  panelInstanceId?: string;
  embedded?: boolean;
  watchAgentId?: string;
  linkedScreenId?: string;
}) {
  const entry = decideRemoteDesktopEntry({
    serverId,
    streamIntent:
      autoOpen ??
      (panelInstanceId ? getRemoteDesktopHandoff(serverId, panelInstanceId) : undefined),
  });
  if (entry.kind === "invalid-host") return <ChooseHost />;
  return (
    <RemoteDesktopScreen
      serverId={serverId}
      embedded={embedded}
      panelInstanceId={panelInstanceId}
      watchAgentId={watchAgentId}
      linkedScreenId={linkedScreenId}
      {...(entry.kind === "explicit-stream" ? { autoOpen: entry.streamIntent } : {})}
    />
  );
}

function ChooseHost() {
  const { t } = useTranslation();
  const router = useRouter();
  const chooseHost = useHostChooser();
  const pickComputer = useCallback(() => {
    chooseHost({
      title: t("workspace.tabs.fallback.remoteDesktop"),
      onChooseHost: (serverId) =>
        router.replace({ pathname: "/remote-desktop", params: { serverId } }),
    });
  }, [chooseHost, router, t]);
  return (
    <View style={styles.panel} testID="desktop-entry-choose-host">
      <Text accessibilityRole="header" style={styles.title}>
        {t("workspace.tabs.fallback.remoteDesktop")}
      </Text>
      <Text style={styles.message}>{t("localApps.chooseHost.message")}</Text>
      <View style={styles.actions}>
        <Button onPress={pickComputer}>{t("localApps.chooseHost.action")}</Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  panel: {
    flex: 1,
    width: "100%",
    maxWidth: 480,
    alignSelf: "center",
    justifyContent: "center",
    alignItems: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[6],
  },
  title: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
    textAlign: "center",
  },
  message: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
  },
  actions: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center" },
}));
