import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsSection, SettingsSwitch } from "@/components/settings";
import { getIsElectron } from "@/constants/platform";
import { useDesktopSettings } from "@/desktop/settings/desktop-settings";

export function DiscordPresenceSettingsSection() {
  return getIsElectron() ? <DiscordPresenceControls /> : null;
}

function DiscordPresenceControls() {
  const { t } = useTranslation();
  const { settings, isSaving, updateSettings } = useDesktopSettings();
  if (!settings.discordPresenceAvailable) return null;
  const { enabled, shareAgentCount } = settings.discordPresence;

  return (
    <SettingsSection title={t("discordPresence.title")} testID="settings-discord-presence">
      <SettingsCard>
        <SettingsSwitch
          label={t("discordPresence.label")}
          hint={t("discordPresence.hint")}
          value={enabled}
          disabled={isSaving}
          onValueChange={(value) => {
            void updateSettings({ discordPresence: { enabled: value } }).catch(() => undefined);
          }}
        />
        <SettingsSwitch
          label={t("discordPresence.countLabel")}
          hint={t("discordPresence.countHint")}
          value={shareAgentCount}
          disabled={!enabled || isSaving}
          onValueChange={(value) => {
            void updateSettings({ discordPresence: { shareAgentCount: value } }).catch(
              () => undefined,
            );
          }}
        />
      </SettingsCard>
    </SettingsSection>
  );
}
