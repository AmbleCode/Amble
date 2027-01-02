// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { WelcomeScreen } from "@/components/welcome-screen";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Platform, Text, View } from "react-native";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { savedChats } from "@/features/conversations/workspace-share/guest-ports";
import { useHosts, useHostRegistryLoaded } from "@/runtime/host-runtime";
import { getClientPreviewBridge } from "@/features/mobile-viewer/client-preview";
import { buildOpenProjectRoute } from "@/utils/host-routes";

const containerStyle = { flex: 1 };

/** The route's own states have no screen behind them, so they paint and inset themselves. */
function StatusScreen({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const insetStyle = useMemo(
    () => ({
      paddingTop: insets.top,
      paddingBottom: insets.bottom,
      paddingLeft: insets.left,
      paddingRight: insets.right,
    }),
    [insets.top, insets.bottom, insets.left, insets.right],
  );
  const rootStyle = useMemo(() => [styles.root, insetStyle], [insetStyle]);
  return (
    <View style={rootStyle}>
      <View style={styles.content}>{children}</View>
    </View>
  );
}

export default function WelcomeRoute() {
  const hosts = useHosts();
  const loaded = useHostRegistryLoaded();
  const { manage } = useLocalSearchParams<{ manage?: string }>();
  const router = useRouter();
  const [hasApps, setHasApps] = useState(false);
  const [hasChats, setHasChats] = useState(false);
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
  useEffect(() => {
    let active = true;
    if (loaded && hosts.length === 0 && manage !== "1") {
      // Chats joined by link are saved on this device; a failed read only means no redirect.
      void savedChats
        .list()
        .then((chats) => {
          if (active) setHasChats(chats.length > 0);
          return undefined;
        })
        .catch(() => undefined);
    }
    return () => {
      active = false;
    };
  }, [loaded, hosts.length, manage]);
  if (Platform.OS !== "web" && manage !== "1" && (!loaded || (!hosts.length && checking))) {
    return (
      <StatusScreen>
        <Text accessibilityLiveRegion="polite" style={styles.message}>
          Loading your apps...
        </Text>
      </StatusScreen>
    );
  }
  // A saved computer is the person's destination; the setup screen is for a client that has none.
  if (hosts.length > 0 && manage !== "1") return <Redirect href={buildOpenProjectRoute()} />;
  if ((hasApps || hasChats) && !hosts.length && manage !== "1") return <Redirect href="/viewer" />;
  if (failed && !hosts.length && manage !== "1") {
    return (
      <StatusScreen>
        <Text accessibilityRole="alert" style={styles.message}>
          PREVIEW_CLIENT_FAILED · Saved app connections could not be loaded. Unlock your device and
          retry.
        </Text>
        <Button variant="default" onPress={retry}>
          Retry
        </Button>
        <Button variant="ghost" onPress={manageConnections}>
          Manage connections
        </Button>
      </StatusScreen>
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

const styles = StyleSheet.create((theme) => ({
  root: {
    flex: 1,
    backgroundColor: theme.colors.surface0,
  },
  content: {
    flex: 1,
    alignSelf: "center",
    justifyContent: "center",
    width: "100%",
    maxWidth: 360,
    padding: theme.spacing[6],
    gap: theme.spacing[3],
  },
  message: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    textAlign: "center",
  },
}));
