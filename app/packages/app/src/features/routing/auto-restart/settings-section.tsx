import { useCallback } from "react";
import { useMutation } from "@tanstack/react-query";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { Switch } from "@/components/ui/switch";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";

const SECTION_TITLE = "Usage limits";
const TITLE = "Auto Restart";
const HINT =
  "Continue a chat after the soonest reset when every account in its switching list has hit a usage limit. You can cancel it in the chat.";

/**
 * The computer's opt-in setting, off until the owner turns it on. A computer that is offline or
 * does not offer the setting shows nothing.
 */
export function AutoRestartSection({ serverId }: { serverId: string }) {
  const isConnected = useHostRuntimeIsConnected(serverId);
  const { config, patchConfig } = useDaemonConfig(serverId);
  const mutation = useMutation({
    mutationFn: async (autoRestart: boolean) => {
      const result = await patchConfig({ autoRestart });
      if (!result) throw new Error("Connect to this computer to change its settings.");
      return result;
    },
  });
  const handleValueChange = useCallback(
    (next: boolean) => {
      mutation.mutate(next);
    },
    [mutation],
  );

  if (!isConnected || typeof config?.autoRestart !== "boolean") return null;

  return (
    <SettingsSection title={SECTION_TITLE}>
      <SettingsCard>
        <SettingsRow
          label={TITLE}
          hint={HINT}
          error={mutation.error?.message}
          errorTestID="host-page-auto-restart-error"
          testID="host-page-auto-restart-card"
        >
          <Switch
            value={config.autoRestart}
            onValueChange={handleValueChange}
            disabled={mutation.isPending}
            accessibilityLabel={TITLE}
            testID="host-page-auto-restart-switch"
          />
        </SettingsRow>
      </SettingsCard>
    </SettingsSection>
  );
}
