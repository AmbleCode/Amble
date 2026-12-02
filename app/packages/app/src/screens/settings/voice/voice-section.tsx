import { useCallback, useState } from "react";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsGroup, SettingsRow, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { useVoiceAudioEngineOptional } from "@/contexts/voice-context";
import { managedVoiceDaily, managedVoiceUsage } from "@/features/voice/managed-voice";
import { useHostRuntimeIsConnected, useHosts } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { hostDisplayName } from "@/types/host-connection";
import { settingsStyles } from "@/styles/settings";
import { HostVoicePage } from "./host-voice-page";
import { THINKING_TONE_NATIVE_PCM_BASE64 } from "@/utils/thinking-tone.native-pcm";

type HostedVoiceState =
  | { kind: "no-computer" }
  | { kind: "unknown" }
  | { kind: "unlimited" }
  | { kind: "remaining"; minutes: number }
  | { kind: "exhausted" };

/** Derive the hosted allowance from the computer's advertised capability only. */
export function resolveHostedVoiceState(
  serverInfo: { capabilities?: unknown } | null | undefined,
  hasComputer: boolean,
  now = Date.now(),
): HostedVoiceState {
  if (!hasComputer) return { kind: "no-computer" };
  const usage = managedVoiceUsage(serverInfo, now);
  const daily = managedVoiceDaily(serverInfo, now);
  if (!usage && !daily) return { kind: "unknown" };
  if (usage && !usage.allowed) return { kind: "exhausted" };
  if (usage?.remainingMs === null || usage?.remainingMs === undefined) {
    return { kind: "unlimited" };
  }
  return { kind: "remaining", minutes: Math.max(1, Math.ceil(usage.remainingMs / 60_000)) };
}

export function VoiceSettingsSection({ serverId }: { serverId: string | null }) {
  const { t } = useTranslation();
  const audioEngine = useVoiceAudioEngineOptional();
  const hosts = useHosts();
  const host = hosts.find((candidate) => candidate.serverId === serverId) ?? null;
  const connected = useHostRuntimeIsConnected(serverId ?? "");
  const serverInfo = useSessionStore((state) =>
    serverId ? (state.sessions[serverId]?.serverInfo ?? null) : null,
  );
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const audioAvailable = audioEngine !== null;
  const computerName = host ? hostDisplayName(host) : "";
  const hosted = resolveHostedVoiceState(connected ? serverInfo : null, host !== null);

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

  const hostedHint = (() => {
    switch (hosted.kind) {
      case "no-computer":
        return t("settings.voice.hostedNoComputer");
      case "unknown":
        return t("settings.voice.hostedUnknown");
      case "unlimited":
        return t("settings.voice.hostedUnlimited", { computerName });
      case "remaining":
        return t("settings.voice.hostedRemaining", { minutes: hosted.minutes, computerName });
      case "exhausted":
        return t("settings.voice.hostedExhausted", { computerName });
    }
  })();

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
        <SettingsSection title={t("settings.voice.hostedSection")} testID="settings-voice-hosted">
          <SettingsCard>
            <SettingsRow label={t("settings.voice.hostedSection")} hint={hostedHint} />
          </SettingsCard>
        </SettingsSection>
      </SettingsGroup>
    </>
  );
}

function StatusText({ value }: { value: string }) {
  return <Text style={settingsStyles.rowHint}>{value}</Text>;
}

function StatusNote({ text }: { text: string }) {
  return <Text style={settingsStyles.rowHint}>{text}</Text>;
}
