import { useTranslation } from "react-i18next";
import { SettingsSwitch } from "@/components/settings";
import { useAppSettings } from "@/hooks/use-settings";

/** Settings > Chat > Show prompt cache. Changes only what this device draws. */
export function PromptCacheSetting() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useAppSettings();
  return (
    <SettingsSwitch
      testID="chat-prompt-cache"
      label={t("promptCache.setting")}
      hint={t("promptCache.hint")}
      value={settings.promptCacheMark}
      onValueChange={(promptCacheMark) => void updateSettings({ promptCacheMark })}
    />
  );
}
