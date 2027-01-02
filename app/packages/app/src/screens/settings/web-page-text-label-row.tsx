import { useCallback } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { SettingsRow } from "@/components/settings";
import { Switch } from "@/components/ui/switch";
import { useDaemonConfig } from "@/hooks/use-daemon-config";

// Host-wide, persisted, and applied to the next browser tool result.
export function WebPageTextLabelRow({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const { config, patchConfig } = useDaemonConfig(serverId);
  const mutation = useMutation({
    mutationFn: async (next: boolean) => {
      const result = await patchConfig({ labelPageText: next });
      if (!result) throw new Error(t("workspace.terminal.hostDisconnected"));
      return result;
    },
  });
  const { mutate } = mutation;
  const change = useCallback((next: boolean) => mutate(next), [mutate]);
  if (!config) return null;
  return (
    <SettingsRow
      label={t("settingsTabs.webPageTextLabel.title")}
      hint={t("settingsTabs.webPageTextLabel.hint")}
      error={mutation.error?.message}
      testID="host-page-web-page-text-label"
    >
      <Switch
        value={config.labelPageText === true}
        onValueChange={change}
        disabled={mutation.isPending}
        accessibilityLabel={t("settingsTabs.webPageTextLabel.title")}
        testID="host-page-web-page-text-label-switch"
      />
    </SettingsRow>
  );
}
