import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsSection, SettingsSwitch } from "@/components/settings";
import {
  HIDEABLE_COMPOSER_PILLS,
  setComposerPillShown,
  type HideableComposerPill,
} from "@/composer/pill-visibility";
import { useAppSettings } from "@/hooks/use-settings";

function PillTypeRow({
  pill,
  shown,
  onChange,
}: {
  pill: HideableComposerPill;
  shown: boolean;
  onChange: (pill: HideableComposerPill, shown: boolean) => void;
}) {
  const { t } = useTranslation();
  const handleChange = useCallback((value: boolean) => onChange(pill, value), [onChange, pill]);
  return (
    <SettingsSwitch
      testID={`settings-appearance-chat-pill-${pill}`}
      label={t(`chatPills.types.${pill}`)}
      value={shown}
      onValueChange={handleChange}
    />
  );
}

/** Settings > Appearance > Chat pills: which pill types the chat's row draws. */
export function ChatPillsSection() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useAppSettings();
  const hidden = settings.composerHiddenPills;
  const handleChange = useCallback(
    (pill: HideableComposerPill, shown: boolean) => {
      void updateSettings({ composerHiddenPills: setComposerPillShown(hidden, pill, shown) });
    },
    [hidden, updateSettings],
  );
  return (
    <SettingsSection
      title={t("chatPills.title")}
      info={t("chatPills.hint")}
      testID="settings-appearance-chat-pills"
    >
      <SettingsCard>
        {HIDEABLE_COMPOSER_PILLS.map((pill) => (
          <PillTypeRow
            key={pill}
            pill={pill}
            shown={!hidden.includes(pill)}
            onChange={handleChange}
          />
        ))}
      </SettingsCard>
    </SettingsSection>
  );
}
