import { SettingsSection } from "@/components/settings/headings/settings-section";
import { SafetyReportForm } from "./form";
import { isSafetyReportingEnabled } from "./config";
export function SafetyReportingSection() {
  if (!isSafetyReportingEnabled()) return null;
  return (
    <SettingsSection title="Report a safety concern">
      <SafetyReportForm scope="application" />
    </SettingsSection>
  );
}
