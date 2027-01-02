// Amble: the "Wait for agents before updating" switch for one host.
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useMutation } from "@tanstack/react-query";
import { SettingsRow } from "@/components/settings";
import { Switch } from "@/components/ui/switch";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";

export function UpdateWhenIdleRow({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const isConnected = useHostRuntimeIsConnected(serverId);
  const { config, patchConfig } = useDaemonConfig(serverId);
  const mutation = useMutation({
    mutationFn: async (next: boolean) => {
      const result = await patchConfig({ updateWhenIdle: next });
      if (!result) throw new Error(t("workspace.terminal.hostDisconnected"));
      return result;
    },
  });
  const handleValueChange = useCallback((next: boolean) => mutation.mutate(next), [mutation]);

  // COMPAT(updateWhenIdle): older hosts omit the field and cannot hold their updates.
  if (!isConnected || config?.updateWhenIdle === undefined) return null;

  return (
    <SettingsRow
      label={t("updateWhenIdle.title")}
      hint={t("updateWhenIdle.hint")}
      error={mutation.error?.message}
      testID="update-when-idle-row"
    >
      <Switch
        value={config.updateWhenIdle}
        onValueChange={handleValueChange}
        disabled={mutation.isPending}
        accessibilityLabel={t("updateWhenIdle.title")}
        testID="update-when-idle-switch"
      />
    </SettingsRow>
  );
}
