// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Extracted from host-page.tsx. Tools and instructions are owned by Tools & prompts.
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsSelect } from "@/components/settings";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";

export function OrchestrationAgentSettings({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  return (
    <SettingsSection title={t("settings.aiAgents.orchestration.agentSettings")}>
      <AgentReplyDeliveryCard serverId={serverId} />
    </SettingsSection>
  );
}

const REPLY_DELIVERIES = ["steer", "interrupt", "queue"] as const;
type ReplyDelivery = (typeof REPLY_DELIVERIES)[number];

function AgentReplyDeliveryCard({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const isConnected = useHostRuntimeIsConnected(serverId);
  const { config, patchConfig } = useDaemonConfig(serverId);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const options = useMemo(
    () =>
      REPLY_DELIVERIES.map((value) => ({
        value,
        label: t(`settings.general.defaultSend.options.${value}`),
      })),
    [t],
  );
  const change = useCallback(
    (agentReplyDelivery: ReplyDelivery) => {
      if (isSaving) return;
      setIsSaving(true);
      setSaveError(false);
      void patchConfig({ agentReplyDelivery })
        .then((result) => {
          if (!result) setSaveError(true);
          return;
        })
        .catch(() => setSaveError(true))
        .finally(() => setIsSaving(false));
    },
    [isSaving, patchConfig],
  );

  // COMPAT(agentReplyDelivery): a computer that does not report the setting does not offer it.
  const value = config?.agentReplyDelivery;
  if (!isConnected || !value) return null;

  return (
    <SettingsCard testID="agent-reply-delivery-card">
      <SettingsSelect
        label={t("agentReplyDelivery.label")}
        hint={t(`agentReplyDelivery.descriptions.${value}`)}
        value={value}
        options={options}
        onValueChange={change}
        disabled={isSaving}
        error={saveError ? t("agentReplyDelivery.saveError") : undefined}
        testID="agent-reply-delivery-select"
      />
    </SettingsCard>
  );
}
