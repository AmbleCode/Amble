// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { WelcomeScreen } from "@/components/welcome-screen";
import { useCallback, useEffect, useState } from "react";
import { Platform, Text, View } from "react-native";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { Button } from "@/components/ui/button";
import { useHosts, useHostRegistryLoaded } from "@/runtime/host-runtime";
import { getClientPreviewBridge } from "@/features/mobile-viewer/client-preview";
import { buildOpenProjectRoute } from "@/utils/host-routes";

const containerStyle = { flex: 1 };

export default function WelcomeRoute() {
  const hosts = useHosts();
  const loaded = useHostRegistryLoaded();
  const { manage } = useLocalSearchParams<{ manage?: string }>();
  const router = useRouter();
  const [hasApps, setHasApps] = useState(false);
  const [checking, setChecking] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const manageConnections = useCallback(() => router.replace("/welcome?manage=1"), [router]);
  const backToApps = useCallback(() => router.replace("/viewer"), [router]);
  useEffect(() => {
    let active = true;
    if (Platform.OS !== "web" && loaded && hosts.length === 0 && manage !== "1") {
      setChecking(true);
      setFailed(false);
      void Promise.resolve(getClientPreviewBridge()?.connections())
        .then((apps) => {
          if (active) setHasApps(!!apps?.length);
          return undefined;
        })
        .catch(() => {
          if (active) setFailed(true);
        })
        .finally(() => {
          if (active) setChecking(false);
        });
    }
    return () => {
      active = false;
    };
  }, [loaded, hosts.length, manage, attempt]);
  if (Platform.OS !== "web" && manage !== "1" && (!loaded || (!hosts.length && checking))) {
    return <Text accessibilityLiveRegion="polite">Loading your apps...</Text>;
  }
  // A saved computer is the person's destination; the setup screen is for a client that has none.
  if (hosts.length > 0 && manage !== "1") return <Redirect href={buildOpenProjectRoute()} />;
  if (hasApps && !hosts.length && manage !== "1") return <Redirect href="/viewer" />;
  if (failed && !hosts.length && manage !== "1") {
    return (
      <View>
        <Text accessibilityRole="alert">
          PREVIEW_CLIENT_FAILED · Saved app connections could not be loaded. Unlock your device and
          retry.
        </Text>
        <Button onPress={retry}>Retry</Button>
        <Button onPress={manageConnections}>Manage connections</Button>
      </View>
    );
  }
  if (manage === "1" && !hosts.length && Platform.OS !== "web") {
    return (
      <View style={containerStyle}>
        <Button variant="ghost" onPress={backToApps}>
          Back to apps
        </Button>
        <WelcomeScreen />
      </View>
    );
  }
  // Native app-only connections are resolved above before the connection setup screen.
  // The core welcome screen owns host setup and launch routing.
  return <WelcomeScreen />;
}
