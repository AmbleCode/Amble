import { useCallback, useState } from "react";
import { SettingsCard, SettingsSection, SettingsSwitch } from "@/components/settings";
import {
  callPlatformCapabilities,
  carPlayPreferences,
  setCarPlayChooseChatFirst,
  setCarPlayPlaysSounds,
} from "@/native/call-platform";
import { CarPlayShortcutsSettings } from "./shortcuts-settings";

/** CarPlay preferences kept on this device; shown in Settings > General on CarPlay builds. */
export function CarPlaySettingsSection() {
  const capabilities = callPlatformCapabilities();
  if (!capabilities.carplay) return null;
  return <CarPlaySettingsBody />;
}

function CarPlaySettingsBody() {
  const initial = carPlayPreferences();
  const [chooseChatFirst, setChooseChatFirst] = useState(initial.chooseChatFirst);
  const [playsSounds, setPlaysSounds] = useState(initial.playsSounds);
  const changeChooseChatFirst = useCallback((enabled: boolean) => {
    setChooseChatFirst(enabled);
    setCarPlayChooseChatFirst(enabled);
  }, []);
  const changePlaysSounds = useCallback((enabled: boolean) => {
    setPlaysSounds(enabled);
    setCarPlayPlaysSounds(enabled);
  }, []);
  return (
    <>
      <SettingsSection title="CarPlay" testID="settings-carplay">
        <SettingsCard>
          <SettingsSwitch
            testID="settings-carplay-choose-chat"
            label="Choose a chat first"
            hint="CarPlay opens on your pinned and recent chats, with New voice call at the top. Off: CarPlay opens on your Bots."
            value={chooseChatFirst}
            onValueChange={changeChooseChatFirst}
          />
          <SettingsSwitch
            testID="settings-carplay-sounds"
            label="Status sounds"
            hint="A soft tone when your turn is sent and a low one if voice fails."
            value={playsSounds}
            onValueChange={changePlaysSounds}
          />
        </SettingsCard>
      </SettingsSection>
      <CarPlayShortcutsSettings />
    </>
  );
}
