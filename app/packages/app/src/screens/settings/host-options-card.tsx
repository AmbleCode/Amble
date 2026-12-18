/* eslint-disable react-perf/jsx-no-new-function-as-prop -- Compose existing feature-owned rows. */
import { View } from "react-native";
import { SettingsCard } from "@/components/settings";
import { settingsStyles } from "@/styles/settings";
import { ProviderUpdatesSettingsSection } from "@/features/providers/provider-updates";
import { OpenOnStartupSettingsSection } from "@/features/navigation/open-on-startup";
import { DesktopBackgroundRows } from "@/features/navigation/desktop-background";

export function HostOptionsCard({ serverId }: { serverId: string }) {
  return (
    <ProviderUpdatesSettingsSection
      serverId={serverId}
      renderRows={(updates) => (
        <OpenOnStartupSettingsSection
          serverId={serverId}
          renderRows={(startup) => (
            <DesktopBackgroundRows
              serverId={serverId}
              renderRows={(background) =>
                startup || background || updates ? (
                  <View style={settingsStyles.section}>
                    <SettingsCard testID="host-lifecycle-settings">
                      {startup}
                      {background}
                      {updates}
                    </SettingsCard>
                  </View>
                ) : null
              }
            />
          )}
        />
      )}
    />
  );
}
