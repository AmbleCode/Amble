import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsSection } from "@/components/settings";
import { settingsStyles } from "@/styles/settings";

/** Shared chrome for the ADR-0319 panels: one heading, one owner gate, truthful empty text. */
export function HermesPanel({
  titleKey,
  hintKey,
  testID,
  children,
}: {
  titleKey: string;
  hintKey: string;
  testID: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <SettingsSection title={t(titleKey)} testID={testID}>
      <SettingsCard>
        <Text style={styles.hint}>{t(hintKey)}</Text>
        {children}
      </SettingsCard>
    </SettingsSection>
  );
}

export function PanelNote({ text, error }: { text: string; error?: boolean }) {
  return (
    <Text
      style={error ? settingsStyles.rowError : styles.note}
      accessibilityRole={error ? "alert" : undefined}
    >
      {text}
    </Text>
  );
}

export function PanelRow({ children }: { children: ReactNode }) {
  return <View style={styles.row}>{children}</View>;
}

const styles = StyleSheet.create((theme) => ({
  hint: {
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
  note: {
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
  row: {
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    gap: theme.spacing[2],
  },
}));
