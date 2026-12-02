import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import type { AppBadgeMode } from "@getpaseo/protocol/app-badge";
import { SettingsCard, SettingsRow, SettingsSelect } from "@/components/settings";
import { isFdroidBuild } from "@/constants/build-profile";
import { isNative } from "@/constants/platform";
import { useHostFeatureMap } from "@/runtime/host-features";
import { useHostRuntimeConnectionStatuses, useHosts } from "@/runtime/host-runtime";
import { hostDisplayName } from "@/types/host-connection";
import { useAppBadgeStore } from "./store";

/** The phone's app icon number. Desktop keeps its dock count and has no choice here. */
export function AppBadgeSettings() {
  if (!isNative || isFdroidBuild) return null;
  return <AppBadgeCard />;
}

function AppBadgeCard() {
  const { t } = useTranslation();
  const mode = useAppBadgeStore((state) => state.mode);
  const setMode = useAppBadgeStore((state) => state.setMode);
  const shown = useAppBadgeStore((state) => state.shown);
  const hosts = useHosts();
  const serverIds = useMemo(() => hosts.map((host) => host.serverId), [hosts]);
  const statuses = useHostRuntimeConnectionStatuses(serverIds);
  const supported = useHostFeatureMap(serverIds, "pushAppBadge");
  const options = useMemo<Array<{ value: AppBadgeMode; label: string }>>(
    () => [
      { value: "unread", label: t("appBadge.mode.unread") },
      { value: "needs_you", label: t("appBadge.mode.needsYou") },
      { value: "off", label: t("appBadge.mode.off") },
    ],
    [t],
  );
  const outdated =
    // Only iOS can take a number from a push, so only there does a host's age matter.
    Platform.OS === "ios"
      ? hosts.filter(
          (host) =>
            statuses.get(host.serverId) === "online" && supported.get(host.serverId) !== true,
        )
      : [];
  const caption = {
    unread: t("appBadge.caption.unread"),
    needs_you: t("appBadge.caption.needsYou"),
    off: t("appBadge.caption.off"),
  }[mode];
  return (
    <SettingsCard testID="notification-app-badge-card">
      <SettingsSelect
        label={t("appBadge.title")}
        hint={caption}
        value={mode}
        options={options}
        onValueChange={setMode}
        stackOnCompact
        testID="notification-app-badge"
      />
      {mode === "off" ? null : (
        <SettingsRow
          label={t("appBadge.closed.title")}
          hint={Platform.OS === "ios" ? t("appBadge.closed.ios") : t("appBadge.closed.android")}
          testID="notification-app-badge-closed"
        />
      )}
      {mode !== "off" && shown === false ? (
        <SettingsRow
          label={t("appBadge.blocked.title")}
          hint={Platform.OS === "ios" ? t("appBadge.blocked.ios") : t("appBadge.blocked.android")}
          testID="notification-app-badge-blocked"
        />
      ) : null}
      {mode === "off"
        ? null
        : outdated.map((host) => (
            <SettingsRow
              key={host.serverId}
              label={hostDisplayName(host)}
              hint={t("appBadge.oldHost")}
              testID={`notification-app-badge-old-host-${host.serverId}`}
            />
          ))}
    </SettingsCard>
  );
}
