// The one shape every Bot settings page is drawn in: a titled card of rows. A switch or button sits
// at the row's end; a text field or picker sits under its label at the row's full width. Build pages
// from `SettingsSection` and `SettingsCard` in `@/components/settings` and the rows below, never from
// a bare input, so their edges line up. `bot-settings-pane.browser.test.tsx` checks every page.
import type { ComponentProps, ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsRow } from "@/components/settings";
import { FormTextInput } from "@/components/ui/form-field";
import { SelectField, type SelectFieldProps } from "@/components/ui/select-field";
import { settingsStyles } from "@/styles/settings";

/** Content that is not a label and a control, on the same inset as the rows around it. */
export function PaneInset({ children }: { children: ReactNode }) {
  return <View style={styles.inset}>{children}</View>;
}

/** A sentence of explanation as a row of its own. */
export function PaneNote({ children }: { children: string }) {
  return (
    <View style={styles.inset}>
      <Text style={styles.note}>{children}</Text>
    </View>
  );
}

/** A picker under its label. */
export function PaneSelect<TValue>({
  testID,
  hint,
  ...field
}: SelectFieldProps<TValue> & { testID?: string }) {
  return (
    <SettingsRow
      label={field.label}
      hint={hint ?? field.selectedDisplay?.description}
      error={field.error ?? undefined}
      layout="stacked"
      testID={testID}
    >
      <SelectField {...field} field={false} />
    </SettingsRow>
  );
}

/** A text field under its label. */
export function PaneText({
  label,
  hint,
  testID,
  inputTestID,
  ...input
}: {
  label: string;
  hint?: string;
  testID?: string;
  inputTestID?: string;
} & ComponentProps<typeof FormTextInput>) {
  return (
    <SettingsRow label={label} hint={hint} layout="stacked" testID={testID}>
      <FormTextInput accessibilityLabel={label} testID={inputTestID} {...input} />
    </SettingsRow>
  );
}

const styles = StyleSheet.create((theme) => ({
  inset: {
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
    gap: theme.spacing[3],
  },
  note: { ...settingsStyles.rowHint, marginTop: 0 },
}));
