import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Platform, ScrollView, Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useHosts, useHostRegistryLoaded } from "@/runtime/host-runtime";
import {
  getClientPreviewBridge,
  ViewerHome,
  ReceivedAppsScreen,
} from "@/features/mobile-viewer/client-preview";
import { readRemoteAppTarget } from "@/features/remote-desktop/remote-app/target";
import { RemoteAppViewer } from "@/features/remote-desktop/remote-app/viewer";
import { ScreenTitle } from "@/components/headers/screen-title";
import { Button } from "@/components/ui/button";
import { savedChats } from "@/features/conversations/workspace-share/guest-ports";
import { SharedChatsSection } from "@/features/conversations/workspace-share/saved-chats-section";

const keepOpen = () => Promise.resolve(true);

async function hasSavedChats() {
  return (await savedChats.list().catch(() => [])).length > 0;
}

/** The Shared page: chats joined by link, and apps other people shared with this device. */
export default function ViewerRoute() {
  const { t } = useTranslation();
  const loaded = useHostRegistryLoaded();
  const hosts = useHosts();
  const router = useRouter();
  const params = useLocalSearchParams<{ open?: string | string[]; join?: string }>();
  const remoteApp = readRemoteAppTarget(params);
  const openParam = Array.isArray(params.open) ? params.open[0] : params.open;
  const backToWorkspace = useCallback(() => router.replace("/"), [router]);
  const manageConnections = useCallback(() => router.replace("/welcome?manage=1"), [router]);
  const addComputer = useCallback(() => router.push("/settings/general?addHost=viewer"), [router]);
  const bridge = getClientPreviewBridge();
  // The Android library-exit confirmation is not ported; the
  // eligibility report is still accepted so ViewerHome keeps its contract.
  const reportHomeEligibility = useCallback(() => {}, []);
  // A device that also develops projects keeps a way back into them; a viewer-only device
  // never sees the control, because there is nothing behind it.
  const mixedDevice = hosts.length > 0;
  const shared = useMemo(
    () => ({
      title: t("sharedChat.pageTitle"),
      chats: <SharedChatsSection />,
      appsHeading: t("sharedChat.appsHeading"),
    }),
    [t],
  );
  if (!loaded) return null;
  // A remote app opens the full-screen native viewer on this route; the
  // app-only viewer home below stays the fallback for every other case.
  if (remoteApp && Platform.OS !== "web")
    return (
      <RemoteAppViewer
        serverId={remoteApp.serverId}
        sourceId={remoteApp.sourceId}
        title={remoteApp.title}
        grant={remoteApp.grant}
      />
    );
  // A client that cannot show apps still holds the chats.
  if (!bridge)
    return (
      <ScrollView style={styles.root} contentContainerStyle={styles.content}>
        <ScreenTitle>{shared.title}</ScreenTitle>
        {shared.chats}
        <Text accessibilityRole="header" style={styles.heading}>
          {shared.appsHeading}
        </Text>
        <Text style={styles.note}>{t("sharedChat.appsUnavailable")}</Text>
        {mixedDevice ? null : (
          <Button variant="ghost" onPress={manageConnections}>
            {t("library.actions.addComputer")}
          </Button>
        )}
      </ScrollView>
    );
  if (Platform.OS === "web")
    return (
      <ReceivedAppsScreen
        shared={shared}
        {...(openParam ? { initialConnectionId: openParam } : {})}
        onManage={manageConnections}
        {...(mixedDevice ? { onBackToProjects: backToWorkspace } : {})}
        {...(mixedDevice ? { onAddComputer: addComputer } : {})}
      />
    );
  return (
    <ViewerHome
      bridge={bridge}
      shared={shared}
      // A pasted chat link arrives here; its join dialog must not be covered by an app.
      keepListOpen={params.join ? keepOpen : hasSavedChats}
      onHomeEligibilityChange={reportHomeEligibility}
      onManage={manageConnections}
      {...(openParam ? { initialConnectionId: openParam } : {})}
      {...(mixedDevice ? { onBackToProjects: backToWorkspace } : {})}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, backgroundColor: theme.colors.surface1 },
  content: { padding: theme.spacing[4], gap: theme.spacing[4] },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
