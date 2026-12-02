import { RefreshCw } from "lucide-react-native";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { EditingTextInput } from "@/components/ui/text-input";
import { settingsStyles } from "@/styles/settings";

export function PairedDevicesHeader({
  busy,
  refreshing,
  onRefresh,
}: {
  busy: boolean;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  return (
    <View style={styles.listHeader}>
      <Text accessibilityRole="header" style={styles.heading}>
        Paired Devices
      </Text>
      <Button
        variant="outline"
        size="sm"
        leftIcon={RefreshCw}
        loading={refreshing}
        disabled={busy}
        onPress={onRefresh}
      >
        Refresh devices
      </Button>
    </View>
  );
}

export function OwnerDeviceInvitationForm({
  label,
  onLabel,
  busy,
  issued,
  onApprove,
}: {
  label: string;
  onLabel: (value: string) => void;
  busy: boolean;
  issued: boolean;
  onApprove: () => void;
}) {
  return (
    <View style={styles.stack}>
      <Text style={styles.text}>
        Owners can use every project, agent, file, terminal and computer setting. This grants full
        access to this computer.
      </Text>
      <Text style={styles.heading}>2 · Name the device</Text>
      <EditingTextInput
        accessibilityLabel="Full Access device name"
        maxLength={80}
        editable={!busy}
        placeholder="e.g. Jon's laptop"
        initialValue={label}
        onChangeText={onLabel}
        style={styles.input}
      />
      <Button
        testID="pair-device-owner-create"
        disabled={busy || !label.trim()}
        onPress={onApprove}
      >
        {issued ? "Create new pairing link" : "Create pairing link"}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  stack: { gap: theme.spacing[3] },
  listHeader: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    gap: theme.spacing[3],
    marginTop: theme.spacing[3],
  },
  heading: { color: theme.colors.foreground, fontWeight: theme.fontWeight.semibold },
  text: { color: theme.colors.foreground },
  input: {
    color: theme.colors.foreground,
    padding: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    minWidth: 0,
  },
}));
