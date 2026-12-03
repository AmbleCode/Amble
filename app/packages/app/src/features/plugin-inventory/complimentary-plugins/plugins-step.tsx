import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsCard, SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type {
  AddonDownloadState,
  ComplimentaryPluginId,
  PluginsSetupController,
} from "./plugins-setup";

const ROWS: readonly { id: ComplimentaryPluginId; label: string; hintKey: string }[] = [
  { id: "amble-design", label: "Amble Design", hintKey: "designHint" },
  { id: "video-editor", label: "Video Editor", hintKey: "videoHint" },
];

/**
 * A download menu: each add-on starts on, nothing downloads until Continue, and Continue installs
 * the chosen ones this computer does not have yet. A failure stays on the step with Try again;
 * turning an add-on off skips it.
 */
export function PluginsStep({ setup }: { setup: PluginsSetupController }) {
  const { t } = useTranslation();
  const { choices, setChoice, offered, installed, canDownload, states, isApplying, retry } = setup;
  const rows = ROWS.filter((row) => offered[row.id]);
  if (rows.length === 0) {
    return <Text style={styles.note}>{t("onboarding.setup.steps.plugins.none")}</Text>;
  }
  const failed = rows.some((row) => choices[row.id] && states[row.id].kind === "failed");
  return (
    <View style={styles.stack}>
      <SettingsCard>
        {rows.map((row) => (
          <PluginChoiceRow
            key={row.id}
            id={row.id}
            label={row.label}
            hint={t(`onboarding.setup.steps.plugins.${row.hintKey}`)}
            value={choices[row.id]}
            installed={installed[row.id]}
            state={states[row.id]}
            disabled={isApplying || !canDownload}
            onChange={setChoice}
            onRetry={retry}
          />
        ))}
      </SettingsCard>
      {canDownload ? null : (
        <Text style={styles.note}>{t("onboarding.setup.steps.plugins.later")}</Text>
      )}
      {failed ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {t("onboarding.setup.steps.plugins.failed")}
        </Text>
      ) : null}
    </View>
  );
}

function rowStatus(
  t: (key: string) => string,
  installed: boolean,
  chosen: boolean,
  state: AddonDownloadState,
): string | null {
  if (state.kind === "installing") return t("onboarding.setup.steps.plugins.installing");
  if (state.kind === "installed") return t("onboarding.setup.steps.plugins.done");
  if (installed) return t("onboarding.setup.steps.plugins.installed");
  if (state.kind === "failed")
    return chosen ? state.message : t("onboarding.setup.steps.plugins.skipped");
  return null;
}

function PluginChoiceRow({
  id,
  label,
  hint,
  value,
  installed,
  state,
  disabled,
  onChange,
  onRetry,
}: {
  id: ComplimentaryPluginId;
  label: string;
  hint: string;
  value: boolean;
  installed: boolean;
  state: AddonDownloadState;
  disabled: boolean;
  onChange: (id: ComplimentaryPluginId, on: boolean) => void;
  onRetry: (id: ComplimentaryPluginId) => Promise<void>;
}) {
  const { t } = useTranslation();
  const handleChange = useCallback((on: boolean) => onChange(id, on), [id, onChange]);
  const handleRetry = useCallback(() => void onRetry(id), [id, onRetry]);
  const status = rowStatus(t, installed, value, state);
  const done = installed || state.kind === "installed";
  return (
    <SettingsRow label={label} hint={status ? `${hint}\n${status}` : hint}>
      {state.kind === "failed" && value && !done ? (
        <Button
          variant="outline"
          size="sm"
          disabled={disabled}
          onPress={handleRetry}
          accessibilityLabel={`${t("onboarding.setup.steps.plugins.retry")}: ${label}`}
        >
          {t("onboarding.setup.steps.plugins.retry")}
        </Button>
      ) : null}
      <Switch
        value={done || value}
        onValueChange={handleChange}
        disabled={disabled || done}
        accessibilityLabel={label}
      />
    </SettingsRow>
  );
}

const styles = StyleSheet.create((theme) => ({
  stack: { gap: theme.spacing[3] },
  note: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
  error: {
    color: theme.colors.destructive,
    fontSize: theme.fontSize.sm,
  },
}));
