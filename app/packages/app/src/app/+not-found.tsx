import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useMemo } from "react";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import {
  parseRelayLinkParam,
  readRelayFragment,
  relayLandingHref,
} from "@/features/pairing/invitation-link/relay-link";

/**
 * The route Expo Router shows for a path it cannot match. An invitation link
 * that lands here still has a destination: a shared link carries its
 * invitation in the fragment, so it is forwarded to the chooser that asks
 * whether to continue in the browser or open the app, instead of dead-ending.
 *
 * Nothing about the unmatched URL is rendered. The built-in screen printed the
 * full address, which put a single-use pairing secret on the page.
 */
export default function NotFoundRoute() {
  const params = useLocalSearchParams<{ "#"?: string | string[] }>();
  const router = useRouter();

  const fragment = useMemo(
    () =>
      readRelayFragment(
        params["#"],
        typeof window === "undefined" ? undefined : window.location?.hash,
      ),
    [params],
  );

  const parsed = useMemo(() => parseRelayLinkParam(fragment), [fragment]);
  const goHome = useCallback(() => router.replace("/welcome"), [router]);

  if (parsed.status === "valid" || parsed.status === "expired") {
    return <Redirect href={relayLandingHref(parsed.invitation.fragment)} />;
  }

  return (
    <ScrollView
      testID="not-found-screen"
      style={styles.root}
      contentContainerStyle={styles.content}
    >
      <View style={styles.card}>
        <Text style={styles.heading} accessibilityRole="header">
          Page not found
        </Text>
        <Text style={styles.text}>
          This address does not match anything in Amble. If you followed an invitation link, it may
          be incomplete or already used — ask the host for a fresh link and open it again.
        </Text>
        <Button onPress={goHome}>Go to Amble</Button>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, backgroundColor: theme.colors.surface1 },
  content: { flexGrow: 1, padding: theme.spacing[4], justifyContent: "center" },
  card: { width: "100%", maxWidth: 560, alignSelf: "center", gap: theme.spacing[3] },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
}));
