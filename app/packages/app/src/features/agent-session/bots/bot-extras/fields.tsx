import { Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { FormTextInput } from "@/components/ui/form-field";

/** A labelled text box as the Bot extras sheets draw it. */
export function TextBox({
  label,
  value,
  onChange,
  placeholder,
  multiline,
  testID,
}: {
  label: string;
  /** Read once: remount with a new key to show another text. */
  value: string;
  onChange(text: string): void;
  placeholder?: string;
  multiline?: boolean;
  testID?: string;
}) {
  return (
    <>
      <Text style={styles.label}>{label}</Text>
      <FormTextInput
        initialValue={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={styles.placeholder.color}
        multiline={multiline}
        style={multiline ? styles.tall : styles.input}
        accessibilityLabel={label}
        testID={testID}
      />
    </>
  );
}

export const styles = StyleSheet.create((theme) => ({
  body: { gap: theme.spacing[3], paddingBottom: theme.spacing[4] },
  label: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  placeholder: { color: theme.colors.foregroundMuted },
  input: {
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing[2],
    color: theme.colors.foreground,
  },
  tall: {
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing[2],
    color: theme.colors.foreground,
    minHeight: 120,
    textAlignVertical: "top",
  },
  mono: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontFamily: theme.fontFamily.mono,
  },
}));
