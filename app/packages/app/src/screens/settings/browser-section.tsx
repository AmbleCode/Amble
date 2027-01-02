import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { DropdownTrigger } from "@/components/ui/dropdown-trigger";
import { BrowserDataSection } from "@/desktop/browser/settings/browser-data-section";
import { SearchEngineRow } from "@/desktop/browser/settings/search-engine-row";
import { useAppSettings, type ServiceUrlBehavior } from "@/hooks/use-settings";

const SERVICE_URL_BEHAVIOR_KEYS = {
  ask: "settings.general.serviceUrls.options.ask",
  "in-app": "settings.general.serviceUrls.options.inApp",
  external: "settings.general.serviceUrls.options.external",
} satisfies Record<ServiceUrlBehavior, string>;
const SERVICE_URL_BEHAVIOR_VALUES: ServiceUrlBehavior[] = ["ask", "in-app", "external"];

function ServiceUrlBehaviorMenuItem({
  value,
  selected,
  onChange,
}: {
  value: ServiceUrlBehavior;
  selected: boolean;
  onChange: (value: ServiceUrlBehavior) => void;
}) {
  const { t } = useTranslation();
  const handleSelect = useCallback(() => onChange(value), [onChange, value]);
  return (
    <DropdownMenuItem selected={selected} onSelect={handleSelect}>
      {t(SERVICE_URL_BEHAVIOR_KEYS[value])}
    </DropdownMenuItem>
  );
}

/** The Browser row for the saved `serviceUrlBehavior` preference. */
export function ServiceUrlBehaviorRow({
  value,
  onChange,
  testID = "settings-browser-service-urls",
}: {
  value: ServiceUrlBehavior;
  onChange: (value: ServiceUrlBehavior) => void;
  testID?: string;
}) {
  const { t } = useTranslation();
  return (
    <SettingsRow
      label={t("settings.general.serviceUrls.label")}
      hint={t("settings.general.serviceUrls.description")}
      testID={testID}
      stackOnCompact
    >
      <DropdownMenu>
        <DropdownTrigger
          accessibilityRole="button"
          accessibilityLabel={t("settings.general.serviceUrls.label")}
        >
          {t(SERVICE_URL_BEHAVIOR_KEYS[value])}
        </DropdownTrigger>
        <DropdownMenuContent side="bottom" align="end" width={200}>
          {SERVICE_URL_BEHAVIOR_VALUES.map((option) => (
            <ServiceUrlBehaviorMenuItem
              key={option}
              value={option}
              selected={value === option}
              onChange={onChange}
            />
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </SettingsRow>
  );
}

export function BrowserSection({
  serviceUrlBehavior,
  onServiceUrlBehaviorChange,
}: {
  serviceUrlBehavior: ServiceUrlBehavior;
  onServiceUrlBehaviorChange: (value: ServiceUrlBehavior) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <SettingsSection title={t("settings.sections.browser")} heading={false}>
        <SettingsCard>
          <ServiceUrlBehaviorRow value={serviceUrlBehavior} onChange={onServiceUrlBehaviorChange} />
          <SearchEngineRow />
        </SettingsCard>
      </SettingsSection>
      <BrowserDataSection />
    </>
  );
}

/** The Browser page of Settings, backed by the saved `serviceUrlBehavior`. */
export function BrowserSettingsSection() {
  const { settings, updateSettings } = useAppSettings();
  const change = useCallback(
    (serviceUrlBehavior: ServiceUrlBehavior) => void updateSettings({ serviceUrlBehavior }),
    [updateSettings],
  );
  return (
    <BrowserSection
      serviceUrlBehavior={settings.serviceUrlBehavior}
      onServiceUrlBehaviorChange={change}
    />
  );
}
