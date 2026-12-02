import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { OwnerNearbyState } from "@getpaseo/protocol/owner-nearby";
import { Alert } from "@/components/ui/alert";

const platforms = {
  ios: "iOS",
  android: "Android",
  macos: "macOS",
  windows: "Windows",
  linux: "Linux",
  unknown: "Amble device",
};

export function NearbyRequestNotice({ requests }: { requests: OwnerNearbyState["requests"] }) {
  return (
    <Alert title="Client wants to connect" testID="nearby-client-notice">
      <View style={styles.details} accessibilityLiveRegion="polite">
        {requests?.map((request) => (
          <View key={request.id} style={styles.device}>
            <Text style={styles.name}>{request.client?.name ?? "Nearby device"}</Text>
            <Text style={styles.detail}>
              {[request.client && platforms[request.client.platform], request.address]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </View>
        ))}
        <Text style={styles.detail}>
          Device details are unverified. Share the code only if you started this.
        </Text>
      </View>
    </Alert>
  );
}

const styles = StyleSheet.create((theme) => ({
  details: { flex: 1, minWidth: 0, gap: theme.spacing[2] },
  device: { gap: theme.spacing[1] },
  name: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  detail: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
