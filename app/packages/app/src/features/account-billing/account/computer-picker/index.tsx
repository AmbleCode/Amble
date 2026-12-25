import { Text, View } from "react-native";
import RotateCw from "lucide-react-native/icons/rotate-cw";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { CONTROL_HEIGHTS } from "@/components/ui/control-geometry";

/** Shared presentation; each picker retains its own refresh and admission owner. */
export function AccountComputerPickerHeader({
  onRefresh,
  refreshing,
  disabled = false,
}: {
  onRefresh(): void;
  refreshing: boolean;
  disabled?: boolean;
}) {
  return (
    <View style={styles.header} testID="account-computer-picker-header">
      <View style={styles.refreshSlot} />
      <Text style={styles.title} accessibilityRole="header">
        Select Computers To Pair With
      </Text>
      <Button
        variant="ghost"
        style={styles.refreshSlot}
        leftIcon={RotateCw}
        accessibilityLabel="Refresh computers"
        testID="account-computers-refresh"
        disabled={disabled}
        loading={refreshing}
        onPress={onRefresh}
      />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  refreshSlot: {
    width: CONTROL_HEIGHTS.md,
    flexShrink: 0,
    paddingHorizontal: 0,
  },
  title: {
    flex: 1,
    textAlign: "center",
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
}));

export { AccountComputerTile } from "./tile";
