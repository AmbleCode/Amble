import { useCallback } from "react";
import { SettingsSwitch } from "@/components/settings";
import { useAppSettings } from "@/hooks/use-settings";

/**
 * Device-local switch for showing an estimated token rate in agent tab
 * tooltips. The value is derived from streamed text; it grants no provider or
 * host access and changes presentation only. Rendered in Settings > Chat & panes.
 */
export function AgentTelemetrySetting() {
  const { settings, updateSettings } = useAppSettings();
  const setEnabled = useCallback(
    (agentTelemetryEnabled: boolean) => {
      void updateSettings({ agentTelemetryEnabled }).catch(() => undefined);
    },
    [updateSettings],
  );
  return (
    <SettingsSwitch
      testID="appearance-agent-telemetry"
      label="Token speed"
      hint="Shows an estimated tokens-per-second rate beside the agent ID in tab tooltips for the current or last turn."
      value={settings.agentTelemetryEnabled}
      onValueChange={setEnabled}
    />
  );
}
