import { useCallback, useMemo, useState, type ReactElement } from "react";
import { Alert, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import X from "lucide-react-native/icons/x";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { AgentProvider } from "@getpaseo/protocol/agent-types";
import { CombinedModelSelector } from "@/components/combined-model-selector";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Switch } from "@/components/ui/switch";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { buildSelectableProviderSelectorProviders } from "@/provider-selection/provider-selection";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { OrchestrationModelSelection as OrchestrationModelSelectionSwitch } from "./orchestration-model-selection";
import { OrchestrationWorkerLimit } from "./orchestration-worker-limit";
import {
  addSubAgent,
  createEnabledPatch,
  createOrchestratorPatch,
  createSubAgentsPatch,
  withSaveTimeout,
  findUnavailableRefs,
  formatModelRef,
  getOrchestrationState,
  hasSelectableProviders,
  removeSubAgent,
  resolveRefDisplay,
  type OrchestrationModelSelection,
} from "./orchestration-config";

const ThemedX = withUnistyles(X);
const mutedColorMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const removeIcon = <ThemedX size={ICON_SIZE.sm} uniProps={mutedColorMapping} />;

function SubAgentRow({
  selection,
  modelLabel,
  hint,
  isUnavailable,
  disabled,
  removeAccessibilityLabel,
  onRemove,
}: {
  selection: OrchestrationModelSelection;
  modelLabel: string;
  hint: string;
  isUnavailable: boolean;
  disabled: boolean;
  removeAccessibilityLabel: string;
  onRemove: (selection: OrchestrationModelSelection) => void;
}): ReactElement {
  const handleRemove = useCallback(() => onRemove(selection), [onRemove, selection]);
  return (
    <View
      style={[settingsStyles.row, settingsStyles.rowBorder]}
      testID={`orchestration-sub-agent-${selection.provider}-${selection.model}`}
    >
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle} numberOfLines={2}>
          {modelLabel}
        </Text>
        <Text
          style={isUnavailable ? settingsStyles.rowError : settingsStyles.rowHint}
          numberOfLines={1}
        >
          {hint}
        </Text>
      </View>
      <Button
        variant="ghost"
        size="sm"
        leftIcon={removeIcon}
        onPress={handleRemove}
        disabled={disabled}
        accessibilityLabel={removeAccessibilityLabel}
        style={styles.removeButton}
        testID={`orchestration-remove-sub-agent-${selection.provider}-${selection.model}`}
      />
    </View>
  );
}

function OrchestrationEnableRow({
  enabled,
  isSaving,
  isCatalogLoading,
  hasProviders,
  onEnabledChange,
}: {
  enabled: boolean;
  isSaving: boolean;
  isCatalogLoading: boolean;
  hasProviders: boolean;
  onEnabledChange: (value: boolean) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <View style={settingsStyles.row}>
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>
          {t("settings.host.modelOrchestration.enableTitle")}
        </Text>
        <Text style={settingsStyles.rowHint}>
          {t("settings.host.modelOrchestration.description")}
        </Text>
        {!enabled ? (
          <Text style={settingsStyles.rowHint}>
            Orchestration is off. Saved model choices will be used when you turn it on.
          </Text>
        ) : null}
        {!isCatalogLoading && !hasProviders ? (
          <Text style={settingsStyles.rowHint}>
            {t("settings.host.modelOrchestration.noProviders")}
          </Text>
        ) : null}
      </View>
      <Switch
        value={enabled}
        onValueChange={onEnabledChange}
        disabled={isSaving}
        accessibilityLabel={t("settings.host.modelOrchestration.enableTitle")}
        testID="orchestration-enabled-switch"
      />
    </View>
  );
}

export function OrchestrationSection({
  serverId,
  onSavingChange,
}: {
  serverId: string;
  onSavingChange?: (saving: boolean) => void;
}): ReactElement {
  const { t } = useTranslation();
  const isConnected = useHostRuntimeIsConnected(serverId);
  const { config, patchConfig } = useDaemonConfig(serverId);
  const snapshot = useProvidersSnapshot(serverId);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const providers = useMemo(
    () =>
      buildSelectableProviderSelectorProviders(snapshot.entries, {
        selectedProvider: null,
      }),
    [snapshot.entries],
  );
  const state = useMemo(() => getOrchestrationState(config), [config]);
  const hasProviders = useMemo(() => hasSelectableProviders(snapshot.entries), [snapshot.entries]);
  const unavailableRefs = useMemo(
    () =>
      findUnavailableRefs(
        snapshot.entries,
        state.orchestrator ? [state.orchestrator, ...state.subAgents] : state.subAgents,
      ),
    [snapshot.entries, state.orchestrator, state.subAgents],
  );
  const unavailableKeys = useMemo(
    () => new Set(unavailableRefs.map(formatModelRef)),
    [unavailableRefs],
  );

  const save = useCallback(
    async (patch: Parameters<typeof patchConfig>[0]) => {
      setSaveError(null);
      setIsSaving(true);
      onSavingChange?.(true);
      try {
        await withSaveTimeout(patchConfig(patch), t("settings.host.modelOrchestration.saveError"));
        return true;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setSaveError(message);
        Alert.alert(t("settings.host.modelOrchestration.saveError"), message);
        return false;
      } finally {
        setIsSaving(false);
        onSavingChange?.(false);
      }
    },
    [onSavingChange, patchConfig, t],
  );

  const handleEnabledChange = useCallback(
    (next: boolean) => void save(createEnabledPatch(next)),
    [save],
  );
  const handleWorkerLimitChange = useCallback(
    (orchestration: import("@getpaseo/protocol/messages").OrchestrationConfigPatch) =>
      save({ orchestration }),
    [save],
  );

  const handleOrchestratorSelect = useCallback(
    (provider: AgentProvider, model: string) => {
      // A provider with no catalog offers a Default row (empty id); orchestration needs a named model.
      if (!model.trim()) return;
      void save(createOrchestratorPatch({ provider, model }));
    },
    [save],
  );

  const handleOrchestratorClear = useCallback(
    () => void save(createOrchestratorPatch(null)),
    [save],
  );

  const handleSubAgentAdd = useCallback(
    (provider: AgentProvider, model: string) => {
      if (!model.trim()) return;
      void save(createSubAgentsPatch(addSubAgent(state.subAgents, { provider, model })));
    },
    [save, state.subAgents],
  );

  const handleSubAgentRemove = useCallback(
    (selection: OrchestrationModelSelection) =>
      void save(createSubAgentsPatch(removeSubAgent(state.subAgents, selection))),
    [save, state.subAgents],
  );

  const handleSelectorOpen = useCallback(() => {
    snapshot.refetchIfStale(state.orchestrator?.provider ?? null);
  }, [snapshot, state.orchestrator]);

  const handleRetryProvider = useCallback(
    (provider: AgentProvider) => snapshot.refresh([provider]),
    [snapshot],
  );

  if (!isConnected) {
    return (
      <SettingsSection
        title={t("settings.host.modelOrchestration.sectionTitle")}
        testID="orchestration-section"
      >
        <View style={settingsStyles.card} testID="orchestration-unavailable">
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>{t("settings.host.orchestration.unavailable")}</Text>
          </View>
        </View>
      </SettingsSection>
    );
  }

  const isCatalogLoading = snapshot.isLoading || snapshot.isFetching;
  const showEmptyProviders = !config || (!isCatalogLoading && !hasProviders);

  return (
    <SettingsSection
      title={t("settings.host.modelOrchestration.sectionTitle")}
      testID="orchestration-section"
    >
      <View style={settingsStyles.card} testID="orchestration-card">
        {!config ? (
          <View style={settingsStyles.row} testID="orchestration-loading">
            <View style={styles.loadingRow}>
              <LoadingSpinner size={14} color={styles.spinnerColor.color} />
              <Text style={settingsStyles.rowHint}>
                {t("settings.host.modelOrchestration.loading")}
              </Text>
            </View>
          </View>
        ) : (
          <>
            <OrchestrationEnableRow
              enabled={state.enabled}
              isSaving={isSaving}
              isCatalogLoading={isCatalogLoading}
              hasProviders={hasProviders}
              onEnabledChange={handleEnabledChange}
            />
            <View style={[settingsStyles.row, settingsStyles.rowBorder, styles.modelChoiceRow]}>
              <View style={styles.modelChoiceText}>
                <Text style={settingsStyles.rowTitle}>
                  {t("settings.host.modelOrchestration.orchestratorTitle")}
                </Text>
                <Text style={settingsStyles.rowHint}>
                  {t("settings.host.modelOrchestration.orchestratorHint")}
                </Text>
                {state.orchestrator && unavailableKeys.has(formatModelRef(state.orchestrator)) ? (
                  <Text
                    style={settingsStyles.rowError}
                    testID="orchestration-orchestrator-unavailable"
                  >
                    {t("settings.host.modelOrchestration.modelUnavailable", {
                      model: formatModelRef(state.orchestrator),
                    })}
                  </Text>
                ) : null}
              </View>
              <View style={styles.selectorRow}>
                <CombinedModelSelector
                  providers={providers}
                  selectedProvider={state.orchestrator?.provider ?? ""}
                  selectedModel={state.orchestrator?.model ?? ""}
                  onSelect={handleOrchestratorSelect}
                  isLoading={isCatalogLoading}
                  onOpen={handleSelectorOpen}
                  onRetryProvider={handleRetryProvider}
                  isRetryingProvider={snapshot.isRefreshing}
                  disabled={isSaving || !hasProviders}
                  serverId={serverId}
                  desktopPlacement="bottom-start"
                />
                {state.orchestrator ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onPress={handleOrchestratorClear}
                    disabled={isSaving}
                    accessibilityLabel={t("settings.host.modelOrchestration.clearOrchestrator")}
                    testID="orchestration-clear-orchestrator"
                  >
                    {t("settings.host.modelOrchestration.clear")}
                  </Button>
                ) : null}
              </View>
            </View>
            <View style={[settingsStyles.row, settingsStyles.rowBorder, styles.modelChoiceRow]}>
              <View style={styles.modelChoiceText}>
                <Text style={settingsStyles.rowTitle}>
                  {t("settings.host.modelOrchestration.subAgentsTitle")}
                </Text>
                <Text style={settingsStyles.rowHint}>
                  {t("settings.host.modelOrchestration.subAgentsHint")}
                </Text>
                {showEmptyProviders ? (
                  <Text style={settingsStyles.rowHint}>
                    {t("settings.host.modelOrchestration.noProviders")}
                  </Text>
                ) : null}
              </View>
              {!showEmptyProviders ? (
                <View style={styles.selectorRow}>
                  <CombinedModelSelector
                    key={state.subAgents.map(formatModelRef).join(",")}
                    providers={providers}
                    selectedProvider=""
                    selectedModel=""
                    onSelect={handleSubAgentAdd}
                    isLoading={isCatalogLoading}
                    onOpen={handleSelectorOpen}
                    onRetryProvider={handleRetryProvider}
                    isRetryingProvider={snapshot.isRefreshing}
                    disabled={isSaving || !hasProviders}
                    serverId={serverId}
                    desktopPlacement="bottom-start"
                  />
                </View>
              ) : null}
            </View>
            {state.subAgents.map((selection) => {
              const key = formatModelRef(selection);
              const display = resolveRefDisplay(providers, selection);
              const isUnavailable = unavailableKeys.has(key);
              return (
                <SubAgentRow
                  key={key}
                  selection={selection}
                  modelLabel={display.modelLabel}
                  hint={
                    isUnavailable
                      ? t("settings.host.modelOrchestration.modelUnavailable", { model: key })
                      : display.providerLabel
                  }
                  isUnavailable={isUnavailable}
                  disabled={isSaving}
                  removeAccessibilityLabel={t("settings.host.modelOrchestration.removeSubAgent", {
                    model: key,
                  })}
                  onRemove={handleSubAgentRemove}
                />
              );
            })}
            <OrchestrationWorkerLimit
              serverId={serverId}
              config={config.orchestration}
              disabled={isSaving}
              onChange={handleWorkerLimitChange}
            />
            <OrchestrationModelSelectionSwitch
              serverId={serverId}
              config={config.orchestration}
              disabled={isSaving}
              onChange={handleWorkerLimitChange}
            />
            {saveError ? (
              <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
                <Text style={settingsStyles.rowError} testID="orchestration-save-error">
                  {saveError}
                </Text>
              </View>
            ) : null}
          </>
        )}
      </View>
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  modelChoiceRow: { flexDirection: "column", alignItems: "stretch", gap: theme.spacing[2] },
  modelChoiceText: { minWidth: 0 },
  emptyCard: {
    paddingVertical: theme.spacing[6],
    paddingHorizontal: theme.spacing[4],
    alignItems: "center",
    gap: theme.spacing[3],
  },
  emptyText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    textAlign: "center",
  },
  loadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  selectorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    minWidth: 0,
  },
  removeButton: {
    paddingHorizontal: theme.spacing[2],
  },
  spinnerColor: {
    color: theme.colors.foregroundMuted,
  },
}));
