import { useCallback, useMemo, type ReactElement } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { AgentProvider } from "@getpaseo/protocol/agent-types";
import type { OrchestrationModelRef } from "@getpaseo/protocol/messages";
import { CombinedModelSelector } from "@/components/combined-model-selector";
import { SettingsSection } from "@/components/settings";
import { Switch } from "@/components/ui/switch";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { buildSelectableProviderSelectorProviders } from "@/provider-selection/provider-selection";
import { useHostFeatureMap } from "@/runtime/host-features";
import { useHostRuntimeConnectionStatuses, useHosts } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import { resolveRefDisplay } from "@/screens/settings/orchestration-config";
import { CrossHostModelRow } from "./cross-host-targets-editor";
import {
  findUnavailableCrossHostModels,
  formatCrossHostModelRef,
  resolveCrossHostCandidates,
  type CrossHostCandidate,
} from "./plan";
import { useCrossHostOrchestration } from "./store";

/**
 * Settings subsection for the models each connected computer may start. Every computer is its
 * own card: allow it, then choose the models agents may start there. The choice is this client's
 * preference; the computer still authorizes every agent it runs.
 */
export function CrossHostOrchestrationSubsection({
  primaryServerId,
  disabled,
}: {
  primaryServerId: string;
  disabled: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const hosts = useHosts();
  const otherIds = useMemo(
    () => hosts.filter((host) => host.serverId !== primaryServerId).map((host) => host.serverId),
    [hosts, primaryServerId],
  );
  const statuses = useHostRuntimeConnectionStatuses(otherIds);
  const policySupport = useHostFeatureMap(otherIds, "hostRemoteAccessPolicy");
  const connectedServerIds = useMemo(
    () => new Set(otherIds.filter((id) => statuses.get(id) === "online")),
    [otherIds, statuses],
  );
  const { targets, toggleHost, addModel, removeModel } = useCrossHostOrchestration(primaryServerId);
  const candidates = useMemo(
    () =>
      resolveCrossHostCandidates({
        hosts,
        primaryServerId,
        connectedServerIds,
        targets,
      }),
    [hosts, primaryServerId, connectedServerIds, targets],
  );
  const modelsByServer = useMemo(
    () => new Map(targets.map((target) => [target.serverId, target.models])),
    [targets],
  );

  return (
    <SettingsSection
      title={t("settings.host.modelOrchestration.crossHost.sectionTitle")}
      info={t(
        "Choose which models can be started on each connected computer. Agents here only use the models you allow there.",
      )}
      testID="cross-host-device-models"
      flush
    >
      {candidates.length === 0 ? (
        <View style={settingsStyles.card} testID="cross-host-empty">
          <View style={settingsStyles.row}>
            <Text style={settingsStyles.rowHint}>
              {t("settings.host.modelOrchestration.crossHost.empty")}
            </Text>
          </View>
        </View>
      ) : (
        <View style={styles.cards}>
          {candidates.map((candidate) => (
            <DeviceModelsCard
              key={candidate.serverId}
              candidate={candidate}
              models={modelsByServer.get(candidate.serverId) ?? []}
              needsAccess={candidate.connected && policySupport.get(candidate.serverId) !== true}
              disabled={disabled}
              onToggle={toggleHost}
              onAddModel={addModel}
              onRemoveModel={removeModel}
            />
          ))}
        </View>
      )}
    </SettingsSection>
  );
}

function DeviceModelsCard({
  candidate,
  models,
  needsAccess,
  disabled,
  onToggle,
  onAddModel,
  onRemoveModel,
}: {
  candidate: CrossHostCandidate;
  models: readonly OrchestrationModelRef[];
  needsAccess: boolean;
  disabled: boolean;
  onToggle: (serverId: string) => void;
  onAddModel: (serverId: string, ref: OrchestrationModelRef) => void;
  onRemoveModel: (serverId: string, ref: OrchestrationModelRef) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { serverId, displayName, connected, selected } = candidate;
  const editable = connected && !needsAccess;
  const snapshot = useProvidersSnapshot(serverId, {
    enabled: selected && editable,
  });
  const providers = useMemo(
    () =>
      buildSelectableProviderSelectorProviders(snapshot.entries, {
        selectedProvider: null,
      }),
    [snapshot.entries],
  );
  const unavailableKeys = useMemo(
    () =>
      new Set(
        findUnavailableCrossHostModels(snapshot.entries, models).map(formatCrossHostModelRef),
      ),
    [snapshot.entries, models],
  );
  const isCatalogLoading = snapshot.isLoading || snapshot.isFetching;

  let status = t("Offline");
  if (connected) status = needsAccess ? t("Needs access") : t("Online");

  const handleSelectorOpen = useCallback(() => {
    snapshot.refetchIfStale(null);
  }, [snapshot]);
  const handleRetryProvider = useCallback(
    (provider: AgentProvider) => snapshot.refresh([provider]),
    [snapshot],
  );
  const handleToggle = useCallback(() => onToggle(serverId), [onToggle, serverId]);
  const handleSelect = useCallback(
    (provider: AgentProvider, model: string) => {
      if (model.trim()) onAddModel(serverId, { provider, model });
    },
    [onAddModel, serverId],
  );

  return (
    <View style={settingsStyles.card} testID={`cross-host-target-${serverId}`}>
      <View style={settingsStyles.row}>
        <View style={settingsStyles.rowContent}>
          <Text style={settingsStyles.rowTitle} numberOfLines={1}>
            {displayName}
          </Text>
          <Text style={connected ? settingsStyles.rowHint : settingsStyles.rowError}>{status}</Text>
        </View>
        <Switch
          value={selected}
          onValueChange={handleToggle}
          disabled={disabled || (!editable && !selected)}
          accessibilityLabel={t("settings.host.modelOrchestration.crossHost.enable", {
            host: displayName,
          })}
          testID={`cross-host-toggle-${serverId}`}
        />
      </View>
      {selected ? (
        <>
          <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
            <View style={settingsStyles.rowContent}>
              <Text style={settingsStyles.rowTitle}>{t("Allowed models")}</Text>
              <Text style={settingsStyles.rowHint}>
                {models.length === 0
                  ? t("No models chosen yet. Nothing will start on {{computer}}.", {
                      computer: displayName,
                    })
                  : t("Only these models can be started on {{computer}}.", {
                      computer: displayName,
                    })}
              </Text>
              {connected && !isCatalogLoading && providers.length === 0 ? (
                <Text style={settingsStyles.rowHint}>
                  {t("settings.host.modelOrchestration.crossHost.noProviders", {
                    host: displayName,
                  })}
                </Text>
              ) : null}
            </View>
            {editable ? (
              <CombinedModelSelector
                key={models.map(formatCrossHostModelRef).join(",")}
                providers={providers}
                selectedProvider=""
                selectedModel=""
                onSelect={handleSelect}
                isLoading={isCatalogLoading}
                onOpen={handleSelectorOpen}
                onRetryProvider={handleRetryProvider}
                isRetryingProvider={snapshot.isRefreshing}
                disabled={disabled || (!isCatalogLoading && providers.length === 0)}
                serverId={serverId}
                desktopPlacement="bottom-start"
              />
            ) : null}
          </View>
          {models.map((ref) => (
            <CrossHostModelRow
              key={formatCrossHostModelRef(ref)}
              candidate={candidate}
              model={ref}
              display={resolveRefDisplay(providers, ref)}
              isUnavailable={unavailableKeys.has(formatCrossHostModelRef(ref))}
              disabled={disabled}
              onRemove={(id, model) => onRemoveModel(id, model)}
            />
          ))}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  cards: { gap: theme.spacing[3] },
}));
