import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { Redirect } from "expo-router";
import { MenuHeader } from "@/components/headers/menu-header";
import { Button } from "@/components/ui/button";
import { useDotsAccess } from "./access";
import { NextBotsScreen } from "./next/entry";
import { styles } from "./styles";

export function DotsScreen() {
  const [attempt, setAttempt] = useState(0);
  const access = useDotsAccess(attempt);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  // Authorize the route before host availability: viewer-only devices
  // must keep their restricted surface, and access loading must stay visible.
  if (access === "viewer") return <Redirect href="/viewer" />;
  if (access !== "allowed")
    return (
      <View style={styles.root}>
        <MenuHeader title="Bots" />
        <Text accessibilityLiveRegion="polite" style={styles.muted}>
          {access === "loading"
            ? "Loading…"
            : "Saved app access could not be checked. DOTS_ACCESS_UNAVAILABLE"}
        </Text>
        {access === "unavailable" && <Button onPress={retry}>Retry</Button>}
      </View>
    );
  // Access is decided first, so nothing loads device data for a device that may not see Bots.
  return <NextBotsScreen />;
}
