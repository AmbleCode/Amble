// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useMemo, useRef, useState, type ReactElement } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import X from "lucide-react-native/icons/x";
import { CombinedModelSelector } from "@/components/combined-model-selector";
import { Button } from "@/components/ui/button";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { buildSelectableProviderSelectorProviders } from "@/provider-selection/provider-selection";
import { useHosts } from "@/runtime/host-runtime";
import { selectAgentTurnPresentation, useSessionStore } from "@/stores/session-store";
import {
  addSubAgent,
  createSubAgentsPatch,
  withSaveTimeout,
  formatModelRef,
  getOrchestrationState,
  hasSelectableProviders,
  removeSubAgent,
  resolveRefDisplay,
  type OrchestrationModelSelection,
} from "@/screens/settings/orchestration-config";
import { hostDisplayName } from "@/types/host-connection";
import { canSendRunHelperModels, selectRunHelperModels, sameRefs } from "./local-run";
import type { OrchestrateLocalRun, OrchestratePanelProps } from "./types";

export interface OrchestrateLocalPanelProps extends OrchestratePanelProps {
  /** Hands the run back to the composer, which owns the submission path. */
  onStartRun: (run: OrchestrateLocalRun) => void;
}

function HelperChip({
  selection,
  modelLabel,
  providerLabel,
  removeLabel,
  disabled,
  onRemove,
}: {
  selection: OrchestrationModelSelection;
  modelLabel: string;
  providerLabel: string;
  removeLabel: string;
  disabled: boolean;
  onRemove: (selection: OrchestrationModelSelection) => void;
}): ReactElement {
  const handleRemove = useCallback(() => onRemove(selection), [onRemove, selection]);
  const ref = formatModelRef(selection);
  return (
    <View
      style={styles.chip}
      testID={`orchestrate-local-helper-${selection.provider}-${selection.model}`}
    >
      <View style={styles.chipLabel}>
        <Text style={styles.chipTitle} numberOfLines={1} accessibilityLabel={ref}>
          {modelLabel}
        </Text>
        <Text style={styles.chipHint} numberOfLines={1}>
          {providerLabel}
        </Text>
      </View>
      <Button
        variant="ghost"
        size="sm"
        onPress={handleRemove}
        disabled={disabled}
        leftIcon={X}
        accessibilityLabel={removeLabel}
        testID={`orchestrate-local-remove-helper-${selection.provider}-${selection.model}`}
      />
    </View>
  );
}

/**
 * Mode 1 — On this computer. The agent in this chat is the main agent; it starts
 * helpers here using these models. The panel only chooses the models: the
 * submission itself is the composer's existing Multitask path, so no second
 * submission route exists.
 */
export function OrchestrateLocalPanel({
  primaryServerId,
  agentId,
  task,
  onStartRun,
  renderFooter,
}: OrchestrateLocalPanelProps): ReactElement {
  const { t } = useTranslation();
  const hosts = useHosts();
  const hostName = useMemo(() => {
    const host = hosts.find((entry) => entry.serverId === primaryServerId);
    return host ? hostDisplayName(host) : primaryServerId;
  }, [hosts, primaryServerId]);
  const { config, patchConfig } = useDaemonConfig(primaryServerId);
  const saved = useMemo(() => getOrchestrationState(config), [config]);
  const [perRun, setPerRun] = useState<OrchestrationModelSelection[] | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  // Synchronous guard so two taps in the same tick cannot start two runs.
  const isStarting = useRef(false);

  const helperModels = perRun ?? saved.subAgents;
  const isDraftDirty = perRun !== null && !sameRefs(perRun, saved.subAgents);

  const snapshot = useProvidersSnapshot(primaryServerId);
  const providers = useMemo(
    () =>
      buildSelectableProviderSelectorProviders(snapshot.entries, {
        selectedProvider: null,
      }),
    [snapshot.entries],
  );
  const catalogLoading = snapshot.isLoading || snapshot.isFetching;
  const hasProviders = useMemo(() => hasSelectableProviders(snapshot.entries), [snapshot.entries]);

  const chatAgent = useSessionStore((state) =>
    agentId ? (state.sessions[primaryServerId]?.agents?.get(agentId) ?? null) : null,
  );
  const isAgentRunning = useSessionStore((state) =>
    agentId
      ? selectAgentTurnPresentation(state.sessions[primaryServerId], agentId).isActive
      : false,
  );
  // The same resolution the helper chips and the model selector use, so the
  // main agent is named the way the person named it. A provider or model the
  // catalog does not list keeps its id rather than disappearing.
  const mainAgentLabel = useMemo(() => {
    if (!chatAgent?.provider) return null;
    const ref = { provider: chatAgent.provider, model: chatAgent.model ?? chatAgent.provider };
    const display = resolveRefDisplay(providers, ref);
    return `${display.modelLabel} · ${display.providerLabel}`;
  }, [chatAgent?.model, chatAgent?.provider, providers]);

  const handleAdd = useCallback(
    (provider: string, model: string) => {
      setPerRun((current) => addSubAgent(current ?? saved.subAgents, { provider, model }));
    },
    [saved.subAgents],
  );
  const handleRemove = useCallback(
    (selection: OrchestrationModelSelection) => {
      setPerRun(removeSubAgent(perRun ?? saved.subAgents, selection));
    },
    [perRun, saved.subAgents],
  );
  const handleSaveAsDefault = useCallback(() => {
    if (isSaving) return;
    setSaveError(null);
    setIsSaving(true);
    void withSaveTimeout(
      patchConfig(createSubAgentsPatch(helperModels)),
      t("settings.host.modelOrchestration.saveError"),
    )
      .catch((error: unknown) => {
        setSaveError(error instanceof Error ? error.message : String(error));
      })
      .finally(() => setIsSaving(false));
  }, [helperModels, isSaving, patchConfig, t]);

  const trimmedTask = task.trim();
  let disabledReason: string | null = null;
  if (!agentId) disabledReason = t("orchestrate.local.noChatAgent");
  else if (!trimmedTask) disabledReason = t("orchestrate.local.taskRequired");
  else if (isAgentRunning) disabledReason = t("orchestrate.local.agentBusy");
  else if (
    !canSendRunHelperModels({ task: trimmedTask, perRun: helperModels, saved: saved.subAgents })
  )
    disabledReason = t("orchestrate.local.nativeCommandHelpers");
  const primaryDisabled = disabledReason !== null;

  const handleOpenModelSelector = useCallback(() => snapshot.refetchIfStale(null), [snapshot]);
  const handleRetryProvider = useCallback(
    (provider: string) => snapshot.refresh([provider]),
    [snapshot],
  );

  const handleStart = useCallback(() => {
    if (isStarting.current || primaryDisabled) return;
    isStarting.current = true;
    // The run leaves this sheet immediately, so the footer never shows a busy
    // state of its own here; the duplicate-press guard is the ref above.
    onStartRun({
      task: trimmedTask,
      helperModels: selectRunHelperModels({ perRun: helperModels, saved: saved.subAgents }),
    });
  }, [helperModels, onStartRun, primaryDisabled, saved.subAgents, trimmedTask]);

  return (
    <View style={styles.panel} testID="orchestrate-local-panel">
      <Text style={styles.sectionHeader}>{t("orchestrate.section.whereItRuns")}</Text>
      <View style={styles.readOnlyRow} testID="orchestrate-local-main-agent">
        <Text style={styles.rowTitle} numberOfLines={1}>
          {t("orchestrate.local.mainAgentLabel")}
        </Text>
        <Text
          style={styles.rowValue}
          numberOfLines={1}
          accessibilityLabel={
            mainAgentLabel ? `${mainAgentLabel} on ${hostName}` : t("orchestrate.local.noModel")
          }
        >
          {mainAgentLabel ?? t("orchestrate.local.noModel")}
        </Text>
        <Text style={styles.hint} numberOfLines={1} accessibilityLabel={hostName}>
          {hostName}
        </Text>
        <Text style={styles.hint} numberOfLines={2}>
          {t("orchestrate.local.mainAgentHint")}
        </Text>
      </View>

      <Text style={styles.sectionHeader}>{t("orchestrate.section.models")}</Text>
      <Text style={styles.hint}>{t("orchestrate.local.helperModelsHint")}</Text>
      {helperModels.length === 0 ? (
        <Text style={styles.hint} testID="orchestrate-local-no-helpers">
          {t("orchestrate.local.noHelperModels")}
        </Text>
      ) : (
        helperModels.map((selection) => {
          const display = resolveRefDisplay(providers, selection);
          return (
            <HelperChip
              key={formatModelRef(selection)}
              selection={selection}
              modelLabel={display.modelLabel}
              providerLabel={display.providerLabel}
              removeLabel={t("orchestrate.local.removeHelper", {
                model: formatModelRef(selection),
              })}
              disabled={isSaving}
              onRemove={handleRemove}
            />
          );
        })
      )}
      <View style={styles.addRow}>
        <CombinedModelSelector
          key={helperModels.map(formatModelRef).join(",")}
          providers={providers}
          selectedProvider=""
          selectedModel=""
          onSelect={handleAdd}
          isLoading={catalogLoading}
          onOpen={handleOpenModelSelector}
          onRetryProvider={handleRetryProvider}
          isRetryingProvider={snapshot.isRefreshing}
          disabled={isSaving || !hasProviders}
          serverId={primaryServerId}
          desktopPlacement="bottom-start"
        />
        {!hasProviders && !catalogLoading ? (
          <Text style={styles.hint}>{t("orchestrate.local.noProviders")}</Text>
        ) : null}
      </View>
      {saveError ? (
        <Text style={styles.error} accessibilityRole="alert" testID="orchestrate-local-save-error">
          {saveError}
        </Text>
      ) : null}

      {renderFooter({
        primaryLabel: t("orchestrate.local.startHelpers"),
        onPrimary: handleStart,
        primaryDisabled,
        disabledReason,
        busy: false,
        secondary: isDraftDirty
          ? {
              label: t("orchestrate.saveAsDefault"),
              onPress: handleSaveAsDefault,
              testID: "orchestrate-local-save-default",
            }
          : null,
        extra: null,
      })}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  panel: {
    gap: theme.spacing[2],
  },
  sectionHeader: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  readOnlyRow: {
    gap: theme.spacing[1],
  },
  rowTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  rowValue: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  hint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  error: {
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.sm,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    minHeight: 44,
    paddingLeft: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  chipLabel: {
    flex: 1,
  },
  chipTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  chipHint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  addRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
}));
