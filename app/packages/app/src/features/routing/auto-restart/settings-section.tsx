import { useCallback } from "react";
import { useMutation } from "@tanstack/react-query";
import { SettingsCard, SettingsRow, SettingsSection, SettingsSelect } from "@/components/settings";
import { Switch } from "@/components/ui/switch";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import {
  LIMIT_POLICY_OPTIONS,
  limitPolicyChoice,
  limitPolicyHint,
  withHostLimitPolicy,
  type LimitPolicyChoice,
} from "./model";

const SECTION_TITLE = "Usage limits";
const TITLE = "Auto Restart";
const HINT =
  "Continue a chat after the soonest reset when every account in its switching list has hit a usage limit. You can cancel it in the chat.";
const POLICY_TITLE = "When a limit is hit";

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
  const policy = useMutation({
    mutationFn: async (choice: LimitPolicyChoice) => {
      const result = await patchConfig({
        whenUsageRunsOut: withHostLimitPolicy(config?.whenUsageRunsOut, choice),
      });
      if (!result) throw new Error("Connect to this computer to change its settings.");
      return result;
    },
  });
  const handlePolicyChange = useCallback(
    (choice: LimitPolicyChoice) => {
      policy.mutate(choice);
    },
    [policy],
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
        {/* COMPAT(whenUsageRunsOut): older computers do not report the choice and do not show it. */}
        {config.autoRestart && config.whenUsageRunsOut ? (
          <SettingsSelect
            label={POLICY_TITLE}
            hint={limitPolicyHint(limitPolicyChoice(config.whenUsageRunsOut))}
            value={limitPolicyChoice(config.whenUsageRunsOut)}
            options={LIMIT_POLICY_OPTIONS}
            onValueChange={handlePolicyChange}
            disabled={policy.isPending}
            error={policy.error?.message}
            errorTestID="host-page-limit-policy-error"
            testID="host-page-limit-policy-card"
          />
        ) : null}
      </SettingsCard>
    </SettingsSection>
  );
}
