import { Text } from "react-native";
import { settingsStyles } from "@/styles/settings";

/**
 * Access threshold label. Only Full Access remains: the Developer level is retired
 * (owner decision 2026-11-16) and older stored thresholds read as Full Access.
 */
export function OwnerOnlyAccess({ testID = "owner-only-access" }: { testID?: string }) {
  return (
    <Text style={settingsStyles.rowHint} testID={testID}>
      Full Access
    </Text>
  );
}
