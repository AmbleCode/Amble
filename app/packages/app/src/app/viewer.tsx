import { useCallback } from "react";
import { Platform } from "react-native";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useHosts, useHostRegistryLoaded } from "@/runtime/host-runtime";
import {
  getClientPreviewBridge,
  ViewerHome,
  ReceivedAppsScreen,
} from "@/features/mobile-viewer/client-preview";
import { readRemoteAppTarget } from "@/features/remote-desktop/remote-app/target";
import { RemoteAppViewer } from "@/features/remote-desktop/remote-app/viewer";

export default function ViewerRoute() {
  const loaded = useHostRegistryLoaded();
  const hosts = useHosts();
  const router = useRouter();
  const params = useLocalSearchParams<{ open?: string | string[] }>();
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
  if (!bridge) return <Redirect href="/welcome" />;
  if (Platform.OS === "web")
    return (
      <ReceivedAppsScreen
        {...(openParam ? { initialConnectionId: openParam } : {})}
        onManage={manageConnections}
        {...(mixedDevice ? { onBackToProjects: backToWorkspace } : {})}
        {...(mixedDevice ? { onAddComputer: addComputer } : {})}
      />
    );
  return (
    <ViewerHome
      bridge={bridge}
      onHomeEligibilityChange={reportHomeEligibility}
      onManage={manageConnections}
      {...(openParam ? { initialConnectionId: openParam } : {})}
      {...(mixedDevice ? { onBackToProjects: backToWorkspace } : {})}
    />
  );
}
