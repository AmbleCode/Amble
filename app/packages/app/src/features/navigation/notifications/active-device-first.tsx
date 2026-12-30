import { useCallback, useMemo } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { Switch } from "@/components/ui/switch";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostFeatureMap } from "@/runtime/host-features";
import { useHostRuntimeConnectionStatuses, useHosts } from "@/runtime/host-runtime";
import { hostDisplayName } from "@/types/host-connection";

/**
 * Host-wide push timing preference: notify the device used in the last two minutes first and
 * neighboring devices after a short handoff. Off by default; old hosts omit the capability.
 */
export function ActiveDeviceFirstSettings() {
  const { t } = useTranslation();
  const hosts = useHosts();
  const serverIds = useMemo(() => hosts.map((host) => host.serverId), [hosts]);
  const connectionStatuses = useHostRuntimeConnectionStatuses(serverIds);
  const supported = useHostFeatureMap(serverIds, "notifyActiveClientFirst");
  const eligibleHosts = useMemo(
    () =>
      hosts.filter(
        (host) =>
          connectionStatuses.get(host.serverId) === "online" &&
          supported.get(host.serverId) === true,
      ),
    [connectionStatuses, hosts, supported],
  );
  if (eligibleHosts.length === 0) return null;
  const showHostLabel = eligibleHosts.length > 1;
  return (
    <SettingsSection
      title={t("settings.notifications.activeDeviceFirst.title")}
      heading={false}
      testID="notification-active-device-first"
    >
      <SettingsCard>
        {eligibleHosts.map((host) => (
          <HostActiveDeviceFirstRow
            key={host.serverId}
            serverId={host.serverId}
            label={
              showHostLabel
                ? hostDisplayName(host)
                : t("settings.notifications.activeDeviceFirst.label")
            }
          />
        ))}
      </SettingsCard>
    </SettingsSection>
  );
}

function HostActiveDeviceFirstRow({ serverId, label }: { serverId: string; label: string }) {
  const { t } = useTranslation();
  const { config, patchConfig } = useDaemonConfig(serverId, ["notifyActiveClientFirst"]);
  const mutation = useMutation({
    mutationFn: async (next: boolean) => {
      const result = await patchConfig({ notifyActiveClientFirst: next });
      if (!result) {
        throw new Error(t("workspace.terminal.hostDisconnected"));
      }
      return result;
    },
  });
  const handleValueChange = useCallback(
    (next: boolean) => {
      mutation.mutate(next);
    },
    [mutation],
  );
  const hint = t("settings.notifications.activeDeviceFirst.hint");
  return (
    <SettingsRow
      label={label}
      hint={hint}
      error={mutation.error?.message}
      testID={`notification-active-device-first-${serverId}`}
    >
      <Switch
        value={config ? config.notifyActiveClientFirst === true : null}
        onValueChange={handleValueChange}
        disabled={!config || mutation.isPending}
        accessibilityLabel={label}
        testID={`notification-active-device-first-switch-${serverId}`}
      />
    </SettingsRow>
  );
}
