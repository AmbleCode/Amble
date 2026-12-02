import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { SettingsSwitch } from "@/components/settings";
import type { AppSettings, UseAppSettingsReturn } from "@/hooks/use-settings";

export function ReasoningVisibilitySettings({
  settings,
  updateSettings,
  showThinkingTestID,
}: {
  settings: Pick<AppSettings, "showThinking" | "autoExpandReasoning">;
  updateSettings: UseAppSettingsReturn["updateSettings"];
  showThinkingTestID?: string;
}) {
  const { t } = useTranslation();
  const changeVisibility = useCallback(
    (showThinking: boolean) => void updateSettings({ showThinking }),
    [updateSettings],
  );
  const changeExpansion = useCallback(
    (autoExpandReasoning: boolean) => void updateSettings({ autoExpandReasoning }),
    [updateSettings],
  );

  return (
    <>
      <SettingsSwitch
        testID={showThinkingTestID}
        label={t("settings.general.showThinking.label")}
        hint={t("settings.general.showThinking.description")}
        value={settings.showThinking}
        onValueChange={changeVisibility}
      />
      {settings.showThinking ? (
        <SettingsSwitch
          label={t("settings.general.autoExpandReasoning.label")}
          hint={t("settings.general.autoExpandReasoning.description")}
          value={settings.autoExpandReasoning}
          onValueChange={changeExpansion}
        />
      ) : null}
    </>
  );
}
