import { useCallback, useState } from "react";
import { SettingsCard, SettingsSection, SettingsSwitch } from "@/components/settings";
import {
  callPlatformCapabilities,
  carPlayPreferences,
  setCarPlayChooseChatFirst,
  setCarPlayPlaysSounds,
} from "@/native/call-platform";
import { useCarPlayShortcuts } from "./shortcuts";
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
  const callOnOpen = useCarPlayShortcuts((state) => state.callOnOpen);
  const setCallOnOpen = useCarPlayShortcuts((state) => state.setCallOnOpen);
  const allowByVoice = useCarPlayShortcuts((state) => state.allowByVoice);
  const setAllowByVoice = useCarPlayShortcuts((state) => state.setAllowByVoice);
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
            testID="settings-carplay-call-on-open"
            label="Call when CarPlay opens"
            hint="Starts a voice call with your selected Bot right away."
            value={callOnOpen}
            onValueChange={setCallOnOpen}
          />
          <SettingsSwitch
            testID="settings-carplay-allow-by-voice"
            label="Allow by voice"
            hint="In a car call, saying “Amble allow once” approves one short command that was read out. Anyone in the car who says it is heard. Applies from the next call."
            value={allowByVoice}
            onValueChange={setAllowByVoice}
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
