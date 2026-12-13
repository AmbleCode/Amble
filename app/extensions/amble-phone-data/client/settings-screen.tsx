import type { PluginDeviceData, PluginSurfaceProps } from "@lyre/plugin/client";
import { ScrollView, SettingsRow, SettingsSection } from "@lyre/plugin/client/ui";

/** On the phone, the app's own controls. Elsewhere, where to find them. */
export function settingsScreen(deviceData: PluginDeviceData | undefined) {
  return function PhoneDataScreen(_props: PluginSurfaceProps) {
    if (deviceData) return <deviceData.Settings />;
    return (
      <ScrollView>
        <SettingsSection title="Phone data">
          <SettingsRow
            label="Turn it on from your phone"
            hint="Open Amble on your phone, choose this computer, then Phone data in its settings. Everything is off until you turn it on, one type at a time."
          />
          <SettingsRow
            label="Not in this copy of Amble?"
            hint="Phone data needs a build of the Amble phone app that includes it. Web and desktop apps have nothing to share."
          />
        </SettingsSection>
      </ScrollView>
    );
  };
}
