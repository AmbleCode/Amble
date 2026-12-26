import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { settingsStyles } from "@/styles/settings";

const ThemedChevron = withUnistyles(ChevronRight, (theme) => ({
  color: theme.colors.foregroundMuted,
}));

interface SettingsDetailRowProps {
  label: string;
  /** What the detail is set to, so the row says it without being opened. */
  summary?: string;
  onPress: () => void;
  /** A row that cannot be opened keeps its summary and drops the chevron. */
  disabled?: boolean;
  testID?: string;
}

/** A settings row that opens a detail sheet: label, one-line summary, chevron. */
export function SettingsDetailRow({
  label,
  summary,
  onPress,
  disabled,
  testID,
}: SettingsDetailRowProps) {
  return (
    <Pressable
      style={settingsStyles.row}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={summary ? `${label}: ${summary}` : label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      testID={testID}
    >
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{label}</Text>
        {summary ? <Text style={settingsStyles.rowHint}>{summary}</Text> : null}
      </View>
      {disabled ? null : <ThemedChevron size={16} style={styles.chevron} />}
    </Pressable>
  );
}

const styles = StyleSheet.create(() => ({
  chevron: { flexShrink: 0 },
}));
