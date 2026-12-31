import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Platform, ScrollView, View } from "react-native";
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
import {
  SharedInventory,
  type SharedInventoryProps,
} from "@/features/mobile-viewer/client-preview/shared-inventory";
import { SharedOutgoing } from "@/features/mobile-viewer/client-preview/shared-outgoing";

const keepOpen = () => Promise.resolve(true);

async function hasSavedChats() {
  return (await savedChats.list().catch(() => [])).length > 0;
}

function renderReceived(props: SharedInventoryProps) {
  return <SharedInventory {...props} />;
}

/** The Shared page and the restricted viewer for received app links. */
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
      renderReceived,
      outgoing: <SharedOutgoing />,
    }),
    [t],
  );
  if (!loaded)
    return (
      <View style={styles.loading}>
        <ActivityIndicator accessibilityLabel={t("sharedInventory.loading")} />
      </View>
    );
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
        {renderReceived({ appsUnavailable: true })}
        {shared.outgoing}
        {mixedDevice ? (
          <Button variant="ghost" onPress={backToWorkspace}>
            {t("sharedInventory.backToProjects")}
          </Button>
        ) : (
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
      // A mixed device needs the inventory even when it has only one received app.
      keepListOpen={mixedDevice || params.join ? keepOpen : hasSavedChats}
      onHomeEligibilityChange={reportHomeEligibility}
      onManage={manageConnections}
      {...(openParam ? { initialConnectionId: openParam } : {})}
      {...(mixedDevice ? { onBackToProjects: backToWorkspace } : {})}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, backgroundColor: theme.colors.surface1 },
  content: {
    width: "100%",
    maxWidth: 720,
    alignSelf: "center",
    padding: theme.spacing[4],
    gap: theme.spacing[4],
  },
  loading: { flex: 1, justifyContent: "center", alignItems: "center" },
}));
