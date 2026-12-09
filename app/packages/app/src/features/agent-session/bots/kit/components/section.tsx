import type { ReactNode } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { translateSource, useBotsLocale } from "../strings";

/**
 * A titled group on a page: the settings section's quiet label over what it holds. `leading`
 * stands before the label (the face of the Bot a group is for); `action` sits at its end.
 */
export function Section({
  title,
  leading,
  action,
  info,
  children,
  testID,
}: {
  title?: string;
  leading?: ReactNode;
  action?: ReactNode;
  /** What the section is for, behind an info tip (`DESIGN.md` §1.5). */
  info?: ReactNode;
  children: ReactNode;
  testID?: string;
}) {
  const locale = useBotsLocale();
  if (!title) {
    return (
      <View style={styles.untitled} testID={testID}>
        {action ? <View style={styles.action}>{action}</View> : null}
        {children}
      </View>
    );
  }
  return (
    <SettingsSection
      title={translateSource(title, locale)}
      leading={leading}
      trailing={action}
      info={info}
      flush
      testID={testID}
    >
      {children}
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  untitled: { gap: theme.spacing[3] },
  action: { alignSelf: "flex-end" },
}));
