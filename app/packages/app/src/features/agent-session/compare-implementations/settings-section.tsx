import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsSwitch } from "@/components/settings";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { StatusBadge } from "@/components/ui/status-badge";
import { useAppSettings } from "@/hooks/use-settings";
import { COMPARE_IMPLEMENTATIONS_ENTRY_ENABLED } from "./availability";

export function ComparisonExperimentsSection() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useAppSettings();
  const experimentalLabel = t("compareImplementations.experimental");
  const experimentalBadge = useMemo(
    () => <StatusBadge label={experimentalLabel} />,
    [experimentalLabel],
  );
  const change = useCallback(
    (compareImplementationsEnabled: boolean) => {
      void updateSettings({ compareImplementationsEnabled }).catch(() => undefined);
    },
    [updateSettings],
  );
  if (!COMPARE_IMPLEMENTATIONS_ENTRY_ENABLED) return null;
  return (
    <SettingsSection title={t("compareImplementations.title")} trailing={experimentalBadge}>
      <SettingsCard>
        <SettingsSwitch
          testID="experimental-compare-implementations"
          label={t("compareImplementations.title")}
          hint={t("compareImplementations.hint")}
          value={settings.compareImplementationsEnabled}
          onValueChange={change}
        />
      </SettingsCard>
    </SettingsSection>
  );
}
