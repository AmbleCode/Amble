import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { managedVoiceDaily, managedVoiceUsage } from "@/features/voice/managed-voice";
import { useHostRuntimeIsConnected, useHosts } from "@/runtime/host-runtime";
import { useSessionStore, type DaemonServerInfo } from "@/stores/session-store";
import { hostDisplayName } from "@/types/host-connection";

type HostedVoiceState =
  | { kind: "no-computer" }
  | { kind: "unknown" }
  | { kind: "unlimited" }
  | { kind: "remaining"; minutes: number }
  | { kind: "exhausted" };

export function resolveHostedVoiceState(
  serverInfo: DaemonServerInfo | null,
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

/** What the signed-in plan allows for hosted dictation on this computer. Read-only. */
export function HostedVoiceSection({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const host = useHosts().find((candidate) => candidate.serverId === serverId) ?? null;
  const connected = useHostRuntimeIsConnected(serverId);
  const serverInfo = useSessionStore((state) => state.sessions[serverId]?.serverInfo ?? null);
  const computerName = host ? hostDisplayName(host) : "";
  const hosted = resolveHostedVoiceState(connected ? serverInfo : null, host !== null);
  let hint: string;
  switch (hosted.kind) {
    case "no-computer":
      hint = t("settings.voice.hostedNoComputer");
      break;
    case "unknown":
      hint = t("settings.voice.hostedUnknown");
      break;
    case "unlimited":
      hint = t("settings.voice.hostedUnlimited", { computerName });
      break;
    case "remaining":
      hint = t("settings.voice.hostedRemaining", { minutes: hosted.minutes, computerName });
      break;
    case "exhausted":
      hint = t("settings.voice.hostedExhausted", { computerName });
      break;
  }
  return (
    <SettingsSection title={t("settings.voice.hostedSection")} testID="settings-voice-hosted">
      <SettingsCard>
        <SettingsRow label={t("settings.voice.hostedSection")} hint={hint} />
      </SettingsCard>
    </SettingsSection>
  );
}
