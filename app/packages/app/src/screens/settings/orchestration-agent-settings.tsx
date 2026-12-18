// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Extracted from host-page.tsx.
import { useCallback, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { useIsCompactFormFactor } from "@/constants/layout";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { SettingsCard, SettingsSelect } from "@/components/settings";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { Button } from "@/components/ui/button";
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
      <InjectPaseoToolsCard serverId={serverId} />
      <AgentReplyDeliveryCard serverId={serverId} />
      <AppendSystemPromptCard serverId={serverId} />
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

function InjectPaseoToolsCard({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const isConnected = useHostRuntimeIsConnected(serverId);
  const { config, patchConfig } = useDaemonConfig(serverId);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);

  const handleValueChange = useCallback(
    (next: boolean) => {
      if (isSaving) return;
      setIsSaving(true);
      setSaveError(false);
      void patchConfig({
        mcp: {
          injectIntoAgents: next,
        },
      })
        .then((result) => {
          if (!result) setSaveError(true);
          return;
        })
        .catch(() => setSaveError(true))
        .finally(() => setIsSaving(false));
    },
    [isSaving, patchConfig],
  );

  if (!isConnected) return null;

  return (
    <View style={settingsStyles.card} testID="host-page-inject-mcp-card">
      <View style={settingsStyles.row}>
        <View style={settingsStyles.rowContent}>
          <Text style={settingsStyles.rowTitle}>
            {t("settings.host.orchestration.enableTools.title")}
          </Text>
          <Text style={settingsStyles.rowHint}>
            {t("settings.host.orchestration.enableTools.hint")}
          </Text>
          {saveError ? (
            <Text style={settingsStyles.rowError} testID="orchestration-tools-save-error">
              {t("settings.host.modelOrchestration.saveError")}
            </Text>
          ) : null}
        </View>
        <Switch
          value={config?.mcp?.injectIntoAgents !== false}
          disabled={!config || isSaving}
          onValueChange={handleValueChange}
          accessibilityLabel={t("settings.host.orchestration.enableTools.accessibilityLabel")}
          testID="orchestration-tools-switch"
        />
      </View>
    </View>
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

function AppendSystemPromptCard({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const isConnected = useHostRuntimeIsConnected(serverId);
  const { config, patchConfig } = useDaemonConfig(serverId);
  const isCompact = useIsCompactFormFactor();
  const panelVisible = usePanelVisible();
  const input = useRef<EditingTextInputHandle>(null);
  const persistedPrompt = config?.appendSystemPrompt ?? "";
  const [draft, setDraft] = useState(persistedPrompt);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const header = useMemo<SheetHeader>(
    () => ({ title: t("settings.host.orchestration.systemPrompt.sheetTitle") }),
    [t],
  );

  const hasChanges = draft !== persistedPrompt;

  const handleOpen = useCallback(() => {
    setDraft(persistedPrompt);
    setSaveError(false);
    setIsEditing(true);
  }, [persistedPrompt]);

  const handleClose = useCallback(() => {
    if (isSaving) return;
    setDraft(persistedPrompt);
    setIsEditing(false);
  }, [isSaving, persistedPrompt]);

  const handleSave = useCallback(() => {
    if (isSaving) return;
    setSaveError(false);
    setIsSaving(true);
    void patchConfig({ appendSystemPrompt: draft })
      .then((result) => {
        if (result) setIsEditing(false);
        else setSaveError(true);
        return;
      })
      .catch(() => setSaveError(true))
      .finally(() => setIsSaving(false));
  }, [draft, isSaving, patchConfig]);

  const handleReset = useCallback(() => {
    setDraft(persistedPrompt);
    input.current?.replaceText(persistedPrompt);
    setSaveError(false);
  }, [persistedPrompt]);

  if (!isConnected) return null;

  return (
    <>
      <View style={settingsStyles.card} testID="host-page-append-system-prompt-card">
        <View style={settingsStyles.row}>
          <View style={settingsStyles.rowContent}>
            <Text style={settingsStyles.rowTitle}>
              {t("settings.host.orchestration.systemPrompt.title")}
            </Text>
            <Text style={settingsStyles.rowHint}>
              {t("settings.host.orchestration.systemPrompt.hint")}
            </Text>
          </View>
          <Button
            variant="outline"
            size="sm"
            onPress={handleOpen}
            disabled={!config}
            testID="host-page-append-system-prompt-edit"
          >
            {t("settings.host.orchestration.systemPrompt.edit")}
          </Button>
        </View>
      </View>

      {isEditing && panelVisible ? (
        <AdaptiveModalSheet
          header={header}
          visible
          onClose={handleClose}
          testID="host-page-append-system-prompt-sheet"
          desktopMaxWidth={560}
        >
          <FormTextInput
            ref={input}
            testID="host-page-append-system-prompt-input"
            accessibilityLabel={t("settings.host.orchestration.systemPrompt.accessibilityLabel")}
            initialValue={draft}
            multiline
            size={isCompact ? "md" : "sm"}
            style={styles.promptInput}
            editable={!isSaving}
            onChangeText={setDraft}
            placeholder={t("settings.host.orchestration.systemPrompt.placeholder")}
          />
          {saveError ? (
            <Text style={settingsStyles.rowError} testID="orchestration-prompt-save-error">
              {t("settings.aiAgents.orchestration.saveFailed")}
            </Text>
          ) : null}
          <View style={styles.appendPromptActions}>
            <Button
              variant="ghost"
              size="sm"
              onPress={handleReset}
              disabled={!hasChanges || isSaving}
              testID="host-page-append-system-prompt-reset"
            >
              {t("settings.host.orchestration.systemPrompt.reset")}
            </Button>
            <Button
              variant="default"
              size="sm"
              onPress={handleSave}
              disabled={!hasChanges || isSaving}
              testID="host-page-append-system-prompt-save"
            >
              {isSaving
                ? t("settings.host.orchestration.systemPrompt.saving")
                : t("settings.host.orchestration.systemPrompt.save")}
            </Button>
          </View>
        </AdaptiveModalSheet>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  promptInput: { minHeight: 96, textAlignVertical: "top" },
  appendPromptActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
  },
}));
