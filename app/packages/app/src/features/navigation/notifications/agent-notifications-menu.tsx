import { useCallback, useMemo, type PropsWithChildren } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import Bell from "lucide-react-native/icons/bell";
import BellOff from "lucide-react-native/icons/bell-off";
import Volume2 from "lucide-react-native/icons/volume-2";
import { Text } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import {
  MenuHint,
  MenuItem,
  MenuSeparator,
  MenuSubTrigger,
  menuRowContentInset,
  type MenuPageDefinition,
} from "@/components/ui/menu";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeConnectionStatus } from "@/runtime/host-runtime";
import type { Theme } from "@/styles/theme";
import { useNotificationPreferences, useNotificationPreferencesReady } from "./preferences";
import { useAgentMute } from "./use-agent-mute";
import {
  saveAgentNotificationSound,
  useAgentNotificationSound,
  type NotificationSoundChoice,
} from "./sound/choice";
import { playTone } from "./sound/player";
import { TONE_IDS } from "./sound/tones";

export const AGENT_NOTIFICATIONS_PAGE_ID = "agentNotifications";
export const AGENT_SOUND_PAGE_ID = "agentSound";

const mutedMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const ThemedBell = withUnistyles(Bell);
const ThemedBellOff = withUnistyles(BellOff);
const ThemedVolume2 = withUnistyles(Volume2);

interface AgentTarget {
  serverId: string;
  agentId: string;
}

export function AgentNotificationMenuTrigger({
  serverId,
  agentId,
  testID,
}: AgentTarget & { testID?: string }) {
  const { t } = useTranslation();
  const { muted } = useAgentMute(serverId, agentId);
  const leading = useMemo(
    () =>
      muted ? (
        <ThemedBellOff size={16} uniProps={mutedMapping} />
      ) : (
        <ThemedBell size={16} uniProps={mutedMapping} />
      ),
    [muted],
  );
  return (
    <MenuSubTrigger
      id={AGENT_NOTIFICATIONS_PAGE_ID}
      testID={testID ?? "agent-notifications-menu"}
      value={muted ? t("workspaceNotifications.muted") : undefined}
      leading={leading}
    >
      {t("workspaceNotifications.title")}
    </MenuSubTrigger>
  );
}

export function useAgentNotificationMenuPages(
  target: AgentTarget | null,
): readonly MenuPageDefinition[] {
  const { t } = useTranslation();
  return useMemo(
    () =>
      target
        ? [
            {
              id: AGENT_NOTIFICATIONS_PAGE_ID,
              title: t("workspaceNotifications.title"),
              content: <AgentNotificationPage {...target} />,
            },
            {
              id: AGENT_SOUND_PAGE_ID,
              title: t("settings.notifications.tone.section"),
              content: <AgentSoundPage {...target} />,
            },
          ]
        : [],
    [target, t],
  );
}

function AgentNotificationPage({ serverId, agentId }: AgentTarget) {
  const { t } = useTranslation();
  const ready = useNotificationPreferencesReady();
  const supported = useHostFeature(serverId, "agentNotificationPreferences");
  const { until, muted } = useAgentMute(serverId, agentId);
  const connectionStatus = useHostRuntimeConnectionStatus(serverId);
  const mode = useNotificationPreferences((state) => state.mode);
  const resume = useCallback(
    () => useNotificationPreferences.getState().resumeAgent(serverId, agentId),
    [serverId, agentId],
  );
  const turnOff = useCallback(
    () => useNotificationPreferences.getState().muteAgent(serverId, agentId, null),
    [serverId, agentId],
  );
  const durations = useMemo(
    () =>
      (
        [
          [15, "15 minutes"],
          [60, "1 hour"],
          [120, "2 hours"],
          [480, "8 hours"],
          [1440, "1 day"],
        ] as const
      ).map(([minutes, label]) => ({
        minutes,
        label,
        select: () =>
          useNotificationPreferences
            .getState()
            .muteAgent(serverId, agentId, Date.now() + minutes * 60_000),
      })),
    [serverId, agentId],
  );
  return (
    <>
      {!ready ? (
        <AgentNotificationHint>{t("workspaceNotifications.loading")}</AgentNotificationHint>
      ) : null}
      <AgentNotificationHint>{t("agentNotifications.scope")}</AgentNotificationHint>
      {muted ? (
        <AgentNotificationHint testID="agent-notifications-status">
          {until === null
            ? t("workspaceNotifications.off")
            : t("workspaceNotifications.until", {
                time: new Date(typeof until === "number" ? until : 0).toLocaleString(),
              })}
        </AgentNotificationHint>
      ) : null}
      {connectionStatus !== "online" ? (
        <AgentNotificationHint testID="agent-notifications-offline">
          {t("workspaceNotifications.offline")}
        </AgentNotificationHint>
      ) : null}
      {connectionStatus === "online" && !supported ? (
        <AgentNotificationHint testID="agent-notifications-older-host">
          {t("agentNotifications.olderHost")}
        </AgentNotificationHint>
      ) : null}
      {mode === "off" ? (
        <AgentNotificationHint>{t("agentNotifications.globalOff")}</AgentNotificationHint>
      ) : null}
      <MenuItem
        disabled={!ready}
        testID="agent-notifications-resume"
        selected={!muted}
        onSelect={resume}
      >
        {t("workspaceNotifications.resume")}
      </MenuItem>
      {durations.map(({ minutes, select }) => (
        <MenuItem
          key={minutes}
          disabled={!ready}
          testID={`agent-notifications-mute-${minutes}`}
          onSelect={select}
        >
          {t(`workspaceNotifications.duration${minutes}`)}
        </MenuItem>
      ))}
      <MenuItem
        disabled={!ready}
        testID="agent-notifications-off"
        selected={until === null && muted}
        onSelect={turnOff}
      >
        {t("workspaceNotifications.turnOff")}
      </MenuItem>
      <MenuSeparator />
      <AgentSoundSubTrigger serverId={serverId} agentId={agentId} />
    </>
  );
}

const soundIcon = <ThemedVolume2 size={16} uniProps={mutedMapping} />;

function soundLabel(t: TFunction, choice: NotificationSoundChoice) {
  return t(`settings.notifications.tone.${choice}`);
}

function AgentSoundSubTrigger({ serverId, agentId, testID }: AgentTarget & { testID?: string }) {
  const { t } = useTranslation();
  const override = useAgentNotificationSound(serverId, agentId);
  return (
    <MenuSubTrigger
      id={AGENT_SOUND_PAGE_ID}
      testID={testID ?? "agent-notifications-sound"}
      leading={soundIcon}
      value={
        override === undefined ? t("agentNotifications.soundDefault") : soundLabel(t, override)
      }
    >
      {t("settings.notifications.tone.section")}
    </MenuSubTrigger>
  );
}

function AgentSoundPage({ serverId, agentId }: AgentTarget) {
  const { t } = useTranslation();
  const override = useAgentNotificationSound(serverId, agentId);
  const pick = useCallback(
    (choice: NotificationSoundChoice | undefined) => {
      saveAgentNotificationSound(serverId, agentId, choice);
      if (choice && choice !== "system") playTone(choice);
    },
    [serverId, agentId],
  );
  const clear = useCallback(() => pick(undefined), [pick]);
  return (
    <>
      <MenuHint>{t("settings.notifications.tone.toneHint")}</MenuHint>
      <MenuItem testID="agent-sound-default" selected={override === undefined} onSelect={clear}>
        {t("agentNotifications.soundDefault")}
      </MenuItem>
      <MenuSeparator />
      {(["system", ...TONE_IDS] as const).map((choice) => (
        <MenuItem
          key={choice}
          testID={`agent-sound-${choice}`}
          selected={override === choice}
          onSelect={() => pick(choice)}
        >
          {soundLabel(t, choice)}
        </MenuItem>
      ))}
    </>
  );
}

function AgentNotificationHint({ children, testID }: PropsWithChildren<{ testID?: string }>) {
  return (
    <Text testID={testID} style={styles.hint}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create((theme) => ({
  hint: {
    paddingHorizontal: menuRowContentInset(theme),
    paddingVertical: theme.spacing[2],
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
}));
