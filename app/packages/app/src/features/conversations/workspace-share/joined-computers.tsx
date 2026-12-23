import { Text, View } from "react-native";
import { Monitor } from "lucide-react-native";
import { useUnistyles } from "react-native-unistyles";
import { sharedChatStyles as styles } from "./styles";

/** The computers connected to a shared chat, one chip each. Renders nothing when none joined. */
export function JoinedComputers({ names, testID }: { names: readonly string[]; testID?: string }) {
  const { theme } = useUnistyles();
  if (names.length === 0) return null;
  return (
    <View style={styles.joinedBox} testID={testID}>
      {names.map((name, index) => (
        <View key={`${name}:${index}`} style={styles.joinedChip}>
          <Monitor size={14} color={theme.colors.foregroundMuted} />
          <Text style={styles.joinedName} numberOfLines={1}>
            {name}
          </Text>
        </View>
      ))}
    </View>
  );
}
