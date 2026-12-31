import { StyleSheet } from "react-native-unistyles";
import { Field, FormTextInput } from "@/components/ui/form-field";

const TALL_LINES = 5;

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
    <Field label={label}>
      <FormTextInput
        initialValue={value}
        onChangeText={onChange}
        placeholder={placeholder}
        multiline={multiline}
        numberOfLines={multiline ? TALL_LINES : undefined}
        accessibilityLabel={label}
        testID={testID}
      />
    </Field>
  );
}

export const styles = StyleSheet.create((theme) => ({
  body: { gap: theme.spacing[3], paddingBottom: theme.spacing[4] },
  label: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  mono: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontFamily: theme.fontFamily.mono,
  },
}));
