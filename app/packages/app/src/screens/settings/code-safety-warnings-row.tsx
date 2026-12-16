import { useCallback } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { SettingsRow } from "@/components/settings";
import { Switch } from "@/components/ui/switch";
import { useDaemonConfig } from "@/hooks/use-daemon-config";

// Host-wide, persisted, and applied live by the daemon.
export function CodeSafetyWarningsRow({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const { config, patchConfig } = useDaemonConfig(serverId);
  const mutation = useMutation({
    mutationFn: async (next: boolean) => {
      const result = await patchConfig({ codeSafetyWarnings: next });
      if (!result) throw new Error(t("workspace.terminal.hostDisconnected"));
      return result;
    },
  });
  const { mutate } = mutation;
  const change = useCallback((next: boolean) => mutate(next), [mutate]);
  if (!config) return null;
  return (
    <SettingsRow
      label={t("builtInTools.codeSafety.title")}
      hint={t("builtInTools.codeSafety.hint")}
      error={mutation.error?.message}
      testID="host-page-code-safety-warnings"
    >
      <Switch
        value={config.codeSafetyWarnings !== false}
        onValueChange={change}
        disabled={mutation.isPending}
        accessibilityLabel={t("builtInTools.codeSafety.title")}
        testID="host-page-code-safety-warnings-switch"
      />
    </SettingsRow>
  );
}
