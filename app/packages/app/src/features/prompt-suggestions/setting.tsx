import { useTranslation } from "react-i18next";
import { SettingsSwitch } from "@/components/settings";
import { useAppSettings } from "@/hooks/use-settings";

/** Toggles post-turn next-prompt ghost text and inline past-prompt completion. */
export function PromptSuggestionsSetting() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useAppSettings();
  return (
    <SettingsSwitch
      testID="chat-prompt-suggestions"
      label={t("promptSuggestions.setting")}
      hint={t("promptSuggestions.hint")}
      value={settings.promptSuggestionsEnabled}
      onValueChange={(promptSuggestionsEnabled) =>
        void updateSettings({ promptSuggestionsEnabled })
      }
    />
  );
}
