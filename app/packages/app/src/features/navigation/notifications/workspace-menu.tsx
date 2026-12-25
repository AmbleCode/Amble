import { useCallback, useMemo, type PropsWithChildren } from "react";
import { useTranslation } from "react-i18next";
import Bell from "lucide-react-native/icons/bell";
import BellOff from "lucide-react-native/icons/bell-off";
import { Text } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import {
  MenuItem,
  MenuSubTrigger,
  menuRowContentInset,
  type MenuPageDefinition,
} from "@/components/ui/menu";
import { useHostFeature } from "@/runtime/host-features";
import type { Theme } from "@/styles/theme";
import { useNotificationPreferences, useNotificationPreferencesReady } from "./preferences";
import { useWorkspaceMute } from "./use-workspace-mute";
import { useHostRuntimeConnectionStatus } from "@/runtime/host-runtime";

export const WORKSPACE_NOTIFICATIONS_PAGE_ID = "workspaceNotifications";
const ThemedBell = withUnistyles(Bell);
const ThemedBellOff = withUnistyles(BellOff);
const mutedMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const durations = [
  [15, "15 minutes"],
  [60, "1 hour"],
  [120, "2 hours"],
  [480, "8 hours"],
  [1440, "1 day"],
] as const;
interface Target {
  serverId: string;
  workspaceId: string;
}

export function WorkspaceNotificationMenuTrigger({ serverId, workspaceId }: Target) {
  const { t } = useTranslation();
  const { muted } = useWorkspaceMute(serverId, workspaceId);
  const leading = useMemo(
    () =>
      muted ? (
        <ThemedBellOff size={14} uniProps={mutedMapping} />
      ) : (
        <ThemedBell size={14} uniProps={mutedMapping} />
      ),
    [muted],
  );
  return (
    <MenuSubTrigger
      id={WORKSPACE_NOTIFICATIONS_PAGE_ID}
      testID="workspace-notifications-menu"
      value={muted ? t("workspaceNotifications.muted", { defaultValue: "Muted" }) : undefined}
      leading={leading}
    >
      {t("workspaceNotifications.title", { defaultValue: "Notifications" })}
    </MenuSubTrigger>
  );
}

export function useWorkspaceNotificationMenuPages(
  target: Target | null,
): readonly MenuPageDefinition[] {
  const { t } = useTranslation();
  return useMemo(
    () =>
      target
        ? [
            {
              id: WORKSPACE_NOTIFICATIONS_PAGE_ID,
              title: t("workspaceNotifications.title", { defaultValue: "Notifications" }),
              content: <WorkspaceNotificationPage {...target} />,
            },
          ]
        : [],
    [target, t],
  );
}

function WorkspaceNotificationPage({ serverId, workspaceId }: Target) {
  const { t } = useTranslation();
  const ready = useNotificationPreferencesReady();
  const supported = useHostFeature(serverId, "workspaceNotificationPreferences");
  const { until, muted } = useWorkspaceMute(serverId, workspaceId);
  const connectionStatus = useHostRuntimeConnectionStatus(serverId);
  const mode = useNotificationPreferences((state) => state.mode);
  const resume = useCallback(
    () => useNotificationPreferences.getState().resumeWorkspace(serverId, workspaceId),
    [serverId, workspaceId],
  );
  const turnOff = useCallback(
    () => useNotificationPreferences.getState().muteWorkspace(serverId, workspaceId, null),
    [serverId, workspaceId],
  );
  const options = useMemo(
    () =>
      durations.map(([minutes, label]) => ({
        minutes,
        label,
        select: () =>
          useNotificationPreferences
            .getState()
            .muteWorkspace(serverId, workspaceId, Date.now() + minutes * 60_000),
      })),
    [serverId, workspaceId],
  );
  return (
    <>
      {!ready ? (
        <WorkspaceNotificationHint>
          {t("workspaceNotifications.loading", {
            defaultValue: "Loading notification preferences...",
          })}
        </WorkspaceNotificationHint>
      ) : null}
      <WorkspaceNotificationHint>
        {t("workspaceNotifications.scope", {
          defaultValue: "This workspace on this device. Activity stays visible in Amble.",
        })}
      </WorkspaceNotificationHint>
      {muted ? (
        <WorkspaceNotificationHint testID="workspace-notifications-status">
          {until === null
            ? t("workspaceNotifications.off", { defaultValue: "Notifications are off." })
            : t("workspaceNotifications.until", {
                defaultValue: "Muted until {{time}}",
                time: new Date(typeof until === "number" ? until : 0).toLocaleString(),
              })}
        </WorkspaceNotificationHint>
      ) : null}
      {connectionStatus !== "online" ? (
        <WorkspaceNotificationHint testID="workspace-notifications-offline">
          {t("workspaceNotifications.offline", {
            defaultValue:
              "Reconnect this computer to apply push notification changes. Your saved choice already applies to local alerts.",
          })}
        </WorkspaceNotificationHint>
      ) : null}
      {connectionStatus === "online" && !supported ? (
        <WorkspaceNotificationHint testID="workspace-notifications-older-host">
          {t("workspaceNotifications.olderHost", {
            defaultValue:
              "Update Amble on this computer to mute push notifications by workspace. Your saved choice applies to local alerts only.",
          })}
        </WorkspaceNotificationHint>
      ) : null}
      {mode === "off" ? (
        <WorkspaceNotificationHint>
          {t("workspaceNotifications.globalOff", {
            defaultValue:
              "All activity alerts are off in Settings. Resuming this workspace keeps that setting.",
          })}
        </WorkspaceNotificationHint>
      ) : null}
      <MenuItem
        disabled={!ready}
        testID="workspace-notifications-resume"
        selected={!muted}
        onSelect={resume}
      >
        {t("workspaceNotifications.resume", { defaultValue: "Resume notifications" })}
      </MenuItem>
      {options.map(({ minutes, label, select }) => (
        <MenuItem
          key={minutes}
          disabled={!ready}
          testID={`workspace-notifications-mute-${minutes}`}
          onSelect={select}
        >
          {t(`workspaceNotifications.duration${minutes}`, { defaultValue: `Mute for ${label}` })}
        </MenuItem>
      ))}
      <MenuItem
        disabled={!ready}
        testID="workspace-notifications-off"
        selected={until === null}
        onSelect={turnOff}
      >
        {t("workspaceNotifications.turnOff", { defaultValue: "Turn off notifications" })}
      </MenuItem>
    </>
  );
}

function WorkspaceNotificationHint({ children, testID }: PropsWithChildren<{ testID?: string }>) {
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
