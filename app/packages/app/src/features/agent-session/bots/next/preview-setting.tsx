// "Preview the new Bots layout", saved on this device only: a row in Settings > General and one in
// the current layout's Bots settings > Advanced.
import { router } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { useBotsStrings } from "../kit/strings";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Text } from "../kit/components/text";
import { Toggle } from "../kit/components/toggle";
import { useTranslation } from "react-i18next";
import { SettingsRow } from "@/components/settings";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { setDeviceBotsLayout, useBotsLayoutPreference } from "./switch";

function useBotsLayoutRow() {
  const { t } = useBotsStrings();
  const { on, loaded } = useBotsLayoutPreference();
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const label = t("Preview the new Bots layout");
  const change = useCallback(
    (value: boolean) => {
      setSaving(true);
      setProblem("");
      void setDeviceBotsLayout(value ? "next" : "current")
        // A `ui` link parameter would keep the layout it named; the saved choice now decides.
        .then(() => router.setParams({ ui: undefined }))
        .catch(() =>
          setProblem(t("Could not save this on this device. Try again. DOTS_LAYOUT_UNSAVED")),
        )
        .finally(() => setSaving(false));
    },
    [t],
  );
  const hint = t("Only on this device. Turn it off to go back to the current layout.");
  return { label, hint, on, disabled: !loaded || saving, change, problem };
}

/** The layout choice as a row of the app's own Settings, which everyone reaches on every screen size. */
export function BotsLayoutSettingRow() {
  const { t } = useTranslation();
  const { on, loaded } = useBotsLayoutPreference();
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const change = useCallback(
    (value: "next" | "current") => {
      setSaving(true);
      setProblem("");
      void setDeviceBotsLayout(value)
        // A `ui` link parameter would keep the layout it named; the saved choice now decides.
        .then(() => router.setParams({ ui: undefined }))
        .catch(() => setProblem(t("common.errors.unableToSave")))
        .finally(() => setSaving(false));
    },
    [t],
  );
  const options = useMemo(
    () => [
      {
        value: "next" as const,
        label: t("settings.general.botsLayout.new"),
        testID: "settings-bots-layout-next",
      },
      {
        value: "current" as const,
        label: t("settings.general.botsLayout.legacy"),
        testID: "settings-bots-layout-current",
      },
    ],
    [t],
  );
  return (
    <SettingsRow
      label={t("settings.general.botsLayout.label")}
      hint={t("settings.general.botsLayout.description")}
      error={problem || undefined}
      testID="settings-bots-layout-row"
    >
      <SegmentedControl
        value={loaded ? (on ? "next" : "current") : null}
        onValueChange={saving ? noop : change}
        options={options}
        testID="settings-bots-layout"
      />
    </SettingsRow>
  );
}

function noop() {}

export function BotsLayoutPreviewRow() {
  const { label, hint, on, disabled, change, problem } = useBotsLayoutRow();
  return (
    <View style={styles.root}>
      <View style={styles.row}>
        <View style={styles.words}>
          <Text>{label}</Text>
          <Text variant="caption" tone="muted">
            {hint}
          </Text>
        </View>
        <Toggle
          value={on}
          onValueChange={change}
          disabled={disabled}
          label={label}
          testID="bots-layout-preview"
        />
      </View>
      {problem ? (
        <Text accessibilityRole="alert" variant="caption" tone="danger">
          {problem}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[1] },
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing[3] },
  words: { flex: 1, minWidth: 0, gap: theme.spacing[0.5] },
}));
