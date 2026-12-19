// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Extracted from host-page.tsx. Tools and instructions are owned by Tools & prompts.
import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsSelect } from "@/components/settings";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { Switch } from "@/components/ui/switch";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import type { OrchestrationConfigPatch } from "@getpaseo/protocol/messages";
import { settingsStyles } from "@/styles/settings";

export function OrchestrationAgentSettings({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  return (
    <SettingsSection title={t("settings.aiAgents.orchestration.agentSettings")}>
      <WorkerPermissionCard serverId={serverId} />
      <AgentReplyDeliveryCard serverId={serverId} />
    </SettingsSection>
  );
}

const WORKER_LEVELS = ["ask", "auto", "full"] as const;
type WorkerPermissionLevel = NonNullable<OrchestrationConfigPatch["workerPermissionLevel"]>;

function WorkerPermissionCard({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const isConnected = useHostRuntimeIsConnected(serverId);
  const { config, patchConfig } = useDaemonConfig(serverId);
  const level = config?.orchestration?.workerPermissionLevel;
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const save = async (workerPermissionLevel: WorkerPermissionLevel | null) => {
    if (isSaving) return;
    setIsSaving(true);
    setSaveError(false);
    try {
      if (!(await patchConfig({ orchestration: { workerPermissionLevel } }))) setSaveError(true);
    } catch {
      setSaveError(true);
    } finally {
      setIsSaving(false);
    }
  };
  if (!isConnected || level === undefined) return null;

  return (
    <SettingsCard testID="orchestration-permissions">
      <View style={settingsStyles.row}>
        <View style={settingsStyles.rowContent}>
          <Text style={settingsStyles.rowTitle}>{t("orchestrationWorkerPermissions.title")}</Text>
          <Text style={settingsStyles.rowHint}>{t("orchestrationWorkerPermissions.hint")}</Text>
          {saveError ? (
            <Text style={settingsStyles.rowError}>
              {t("settings.host.modelOrchestration.saveError")}
            </Text>
          ) : null}
        </View>
        <Switch
          value={level !== null}
          onValueChange={(enabled) => void save(enabled ? "ask" : null)}
          disabled={isSaving}
          accessibilityLabel={t("orchestrationWorkerPermissions.title")}
          testID="orchestration-permissions-switch"
        />
      </View>
      {level !== null ? (
        <SettingsSelect
          label={t("orchestrationWorkerPermissions.level")}
          hint={level === "full" ? t("orchestrationWorkerPermissions.fullWarning") : undefined}
          value={level}
          options={WORKER_LEVELS.map((value) => ({
            value,
            label: t(`orchestrationWorkerPermissions.options.${value}`),
          }))}
          onValueChange={(value) => void save(value)}
          disabled={isSaving}
          testID="orchestration-permissions-level"
        />
      ) : null}
    </SettingsCard>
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
