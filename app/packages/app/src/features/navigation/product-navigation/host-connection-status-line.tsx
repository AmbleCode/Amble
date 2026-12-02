import { Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import {
  resolveHostConnectionPresentationLabel,
  type HostConnectionPresentation,
} from "@/utils/host-connection-presentation";

export function HostConnectionStatusLine({
  presentation,
  testID,
  numberOfLines = 1,
}: {
  presentation: HostConnectionPresentation;
  testID?: string;
  numberOfLines?: number;
}) {
  return (
    <Text numberOfLines={numberOfLines} style={styles.status} testID={testID}>
      {resolveHostConnectionPresentationLabel(presentation)}
    </Text>
  );
}

const styles = StyleSheet.create((theme) => ({
  status: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
}));
