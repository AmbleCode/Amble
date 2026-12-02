import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsCard, SettingsRow } from "@/components/settings";
import { Switch } from "@/components/ui/switch";
import type { ComplimentaryPluginId, PluginsSetupController } from "./plugins-setup";

const ROWS: readonly { id: ComplimentaryPluginId; label: string; hintKey: string }[] = [
  { id: "amble-design", label: "Amble Design", hintKey: "designHint" },
  { id: "video-editor", label: "Video Editor", hintKey: "videoHint" },
];

/** Two switches, both on to start; Continue disables any left off. */
export function PluginsStep({ setup }: { setup: PluginsSetupController }) {
  const { t } = useTranslation();
  const { choices, setChoice, offered, isApplying } = setup;
  const rows = ROWS.filter((row) => offered[row.id]);
  if (rows.length === 0) {
    return <Text style={styles.none}>{t("onboarding.setup.steps.plugins.none")}</Text>;
  }
  return (
    <SettingsCard>
      {rows.map((row) => (
        <PluginChoiceRow
          key={row.id}
          id={row.id}
          label={row.label}
          hint={t(`onboarding.setup.steps.plugins.${row.hintKey}`)}
          value={choices[row.id]}
          disabled={isApplying}
          onChange={setChoice}
        />
      ))}
    </SettingsCard>
  );
}

function PluginChoiceRow({
  id,
  label,
  hint,
  value,
  disabled,
  onChange,
}: {
  id: ComplimentaryPluginId;
  label: string;
  hint: string;
  value: boolean;
  disabled: boolean;
  onChange: (id: ComplimentaryPluginId, on: boolean) => void;
}) {
  const handleChange = useCallback((on: boolean) => onChange(id, on), [id, onChange]);
  return (
    <SettingsRow label={label} hint={hint}>
      <Switch
        value={value}
        onValueChange={handleChange}
        disabled={disabled}
        accessibilityLabel={label}
      />
    </SettingsRow>
  );
}

const styles = StyleSheet.create((theme) => ({
  none: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
}));
