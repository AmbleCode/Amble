import { useEffect } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { finishBrowserAuthReturn } from "@/features/mobile-viewer/preview-authentication";
export default function PreviewAuthReturn() {
  useEffect(() => {
    if (typeof window !== "undefined") finishBrowserAuthReturn(window.location, window.history);
  }, []);
  return (
    <View style={styles.root}>
      <Text style={styles.text}>
        Return to your original Amble tab. If its preview has closed, start sign-in again in the
        app.
      </Text>
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, justifyContent: "center", padding: theme.spacing[6] },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
}));
