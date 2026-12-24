import { Text, View } from "react-native";
import Monitor from "lucide-react-native/icons/monitor";
import { withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";
import { sharedChatStyles as styles } from "./styles";

const ThemedMonitor = withUnistyles(Monitor);
const mutedIconMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

/** The computers connected to a shared chat, one chip each. Renders nothing when none joined. */
export function JoinedComputers({ names, testID }: { names: readonly string[]; testID?: string }) {
  if (names.length === 0) return null;
  const unique = Array.from(new Set(names));
  return (
    <View style={styles.joinedBox} testID={testID}>
      {unique.map((name) => (
        <View key={name} style={styles.joinedChip}>
          <ThemedMonitor size={14} uniProps={mutedIconMapping} />
          <Text style={styles.joinedName} numberOfLines={1}>
            {name}
          </Text>
        </View>
      ))}
    </View>
  );
}
