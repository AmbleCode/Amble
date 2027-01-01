import { useCallback, useState } from "react";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsGroup, SettingsRow, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { outputMute } from "@/audio/output-mute";
import { useAppSettings } from "@/hooks/use-settings";
import { useVoiceAudioEngineOptional } from "@/contexts/voice-context";
import { useHostRuntimeIsConnected, useHosts } from "@/runtime/host-runtime";
import { hostDisplayName } from "@/types/host-connection";
import { settingsStyles } from "@/styles/settings";
import { HostVoicePage } from "./host-voice-page";
import { THINKING_TONE_NATIVE_PCM_BASE64 } from "@/utils/thinking-tone.native-pcm";

export function VoiceSettingsSection({ serverId }: { serverId: string | null }) {
  const { t } = useTranslation();
  const audioEngine = useVoiceAudioEngineOptional();
  const hosts = useHosts();
  const host = hosts.find((candidate) => candidate.serverId === serverId) ?? null;
  const connected = useHostRuntimeIsConnected(serverId ?? "");
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const audioAvailable = audioEngine !== null;
  const computerName = host ? hostDisplayName(host) : "";

  const playTest = useCallback(async () => {
    if (!audioEngine || testing) return;
    setTesting(true);
    setTestError(null);
    try {
      const bytes = Buffer.from(THINKING_TONE_NATIVE_PCM_BASE64, "base64");
      await audioEngine.initialize();
      audioEngine.stop();
      await audioEngine.play({
        type: "audio/pcm;rate=16000;bits=16",
        size: bytes.byteLength,
        async arrayBuffer() {
          return Uint8Array.from(bytes).buffer;
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setTestError(t("settings.diagnostics.playbackFailed", { message }));
    } finally {
      setTesting(false);
    }
  }, [audioEngine, t, testing]);

  return (
    <>
      <SettingsGroup
        title={t("settings.voice.thisDeviceSection")}
        testID="settings-voice-this-device"
      >
        <SettingsSection title={t("settings.voice.modeSection")} testID="settings-voice-mode">
          <SettingsCard>
            <SettingsRow
              label={t("settings.voice.modeLabel")}
              hint={
                audioAvailable ? t("settings.voice.modeHint") : t("settings.voice.audioUnavailable")
              }
              testID="settings-voice-mode-row"
            >
              <StatusText
                value={
                  audioAvailable ? t("settings.voice.available") : t("settings.voice.unavailable")
                }
              />
            </SettingsRow>
          </SettingsCard>
        </SettingsSection>
        <SettingsSection title={t("settings.voice.audioSection")} testID="settings-voice-audio">
          <SettingsCard>
            <SettingsRow
              label={t("settings.voice.testAudio")}
              hint={testError ?? t("settings.voice.testAudioHint")}
            >
              <Button
                variant="secondary"
                size="sm"
                onPress={playTest}
                disabled={!audioAvailable || testing}
                testID="settings-voice-test-audio"
              >
                {testing ? t("settings.diagnostics.playing") : t("settings.diagnostics.playTest")}
              </Button>
            </SettingsRow>
          </SettingsCard>
          {outputMute.isSupported ? <MuteWhileDictatingCard /> : null}
          <StatusNote text={t("settings.voice.deviceNote")} />
        </SettingsSection>
      </SettingsGroup>
      <SettingsGroup
        title={
          computerName
            ? t("settings.voice.computerSection", { computerName })
            : t("settings.voice.computerSectionNone")
        }
        testID="settings-voice-computer"
      >
        {serverId ? <HostVoicePage serverId={serverId} /> : null}
        <SettingsSection
          title={t("settings.voice.dictationSection")}
          testID="settings-voice-dictation"
        >
          <SettingsCard>
            <SettingsRow
              label={t("settings.voice.dictationRow")}
              hint={t("settings.voice.dictationRowHint")}
              testID="settings-voice-dictation-row"
            >
              <StatusText
                value={connected ? t("settings.voice.available") : t("settings.voice.unavailable")}
              />
            </SettingsRow>
          </SettingsCard>
        </SettingsSection>
      </SettingsGroup>
    </>
  );
}

function MuteWhileDictatingCard() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useAppSettings();
  const label = t("message.dictation.muteOtherSound");
  const change = useCallback(
    (muteAudioWhileDictating: boolean) => {
      void updateSettings({ muteAudioWhileDictating }).catch(() => undefined);
    },
    [updateSettings],
  );
  return (
    <SettingsCard>
      <SettingsRow label={label}>
        <Switch
          value={settings.muteAudioWhileDictating}
          onValueChange={change}
          accessibilityLabel={label}
        />
      </SettingsRow>
    </SettingsCard>
  );
}

function StatusText({ value }: { value: string }) {
  return <Text style={settingsStyles.rowHint}>{value}</Text>;
}

function StatusNote({ text }: { text: string }) {
  return <Text style={settingsStyles.rowHint}>{text}</Text>;
}
