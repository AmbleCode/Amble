import { useCallback, useMemo, type ReactElement, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import X from "lucide-react-native/icons/x";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { AgentProvider } from "@getpaseo/protocol/agent-types";
import type { OrchestrationModelRef } from "@getpaseo/protocol/messages";
import { CombinedModelSelector } from "@/components/combined-model-selector";
import { Button } from "@/components/ui/button";
import { switchGeometryForLayout } from "@/components/ui/control-geometry";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Switch } from "@/components/ui/switch";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import {
  buildSelectableProviderSelectorProviders,
  type ProviderSelectorProvider,
} from "@/provider-selection/provider-selection";
import { useHostRuntimeConnectionStatuses, useHosts } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import {
  addCrossHostTargetModel,
  findUnavailableCrossHostModels,
  formatCrossHostModelRef,
  removeCrossHostTargetModel,
  resolveCrossHostCandidates,
  toggleCrossHostTarget,
  type CrossHostCandidate,
} from "./plan";
import { useCrossHostOrchestration } from "./store";
import type { CrossHostTarget } from "./types";

const ThemedX = withUnistyles(X);
const mutedColorMapping = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
});
const removeIcon = <ThemedX size={ICON_SIZE.sm} uniProps={mutedColorMapping} />;

/**
 * Where a nested row starts: the computer name's rail, which is past that row's
 * leading switch (34pt) and the 8pt gap after it. Exported so a run-owned row
 * nested under a computer cannot drift from the rail its parent established.
 */
export const CROSS_HOST_NESTED_ROW_INSET = switchGeometryForLayout("md", false).trackWidth + 8;

/**
 * Device and model picker shared by Settings and the `/orchestration` sheet, so
 * a user can choose the computers and models a run may use from either surface.
 * The selection is client-local (see `store.ts`); the host still authorizes every
 * agent it runs.
 */
export function CrossHostTargetsEditor({
  primaryServerId,
  disabled,
  emptyTestID = "cross-host-empty",
  targetsOverride,
  onTargetsChange,
  eligibleServerIds,
  selectableServerIds,
  coordinatorServerId = null,
  renderTargetExtras,
}: {
  primaryServerId: string;
  disabled: boolean;
  emptyTestID?: string;
  eligibleServerIds?: readonly string[];
  /** Keep saved unavailable rows visible, but do not allow editing denied peers. */
  selectableServerIds?: readonly string[];
  /** Per-run draft selection; when set, edits call `onTargetsChange` instead of persisting. */
  targetsOverride?: readonly CrossHostTarget[];
  onTargetsChange?: (targets: CrossHostTarget[]) => void;
  /** The run's coordinator, so a computer that also does work says so. */
  coordinatorServerId?: string | null;
  /** Run-owned content nested under a selected computer, such as its workspace. */
  renderTargetExtras?: (serverId: string) => ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const hosts = useHosts();
  const serverIds = useMemo(() => hosts.map((host) => host.serverId), [hosts]);
  const statuses = useHostRuntimeConnectionStatuses(serverIds);
  const connectedServerIds = useMemo(
    () => new Set(serverIds.filter((serverId) => statuses.get(serverId) === "online")),
    [serverIds, statuses],
  );
  const {
    targets: storedTargets,
    toggleHost,
    addModel,
    removeModel,
  } = useCrossHostOrchestration(primaryServerId);
  const targets = targetsOverride ?? storedTargets;
  const candidates = useMemo(
    () =>
      resolveCrossHostCandidates({
        hosts,
        primaryServerId,
        connectedServerIds,
        targets,
      }).filter(
        (candidate) => !eligibleServerIds || eligibleServerIds.includes(candidate.serverId),
      ),
    [hosts, primaryServerId, connectedServerIds, targets, eligibleServerIds],
  );
  const targetsByServer = useMemo(
    () => new Map(targets.map((target) => [target.serverId, target])),
    [targets],
  );

  const handleToggle = useCallback(
    (serverId: string) => {
      if (onTargetsChange) onTargetsChange(toggleCrossHostTarget(targets, serverId));
      else toggleHost(serverId);
    },
    [onTargetsChange, targets, toggleHost],
  );
  const handleAddModel = useCallback(
    (serverId: string, provider: AgentProvider, model: string) => {
      const ref = { provider, model };
      if (onTargetsChange) onTargetsChange(addCrossHostTargetModel(targets, serverId, ref));
      else addModel(serverId, ref);
    },
    [addModel, onTargetsChange, targets],
  );
  const handleRemoveModel = useCallback(
    (serverId: string, ref: OrchestrationModelRef) => {
      if (onTargetsChange) onTargetsChange(removeCrossHostTargetModel(targets, serverId, ref));
      else removeModel(serverId, ref);
    },
    [onTargetsChange, removeModel, targets],
  );

  if (candidates.length === 0) {
    return (
      <View style={[settingsStyles.row, settingsStyles.rowBorder]} testID={emptyTestID}>
        <Text style={settingsStyles.rowHint}>
          {t("settings.host.modelOrchestration.crossHost.empty")}
        </Text>
      </View>
    );
  }

  return (
    <>
      {candidates.map((candidate) => (
        <CrossHostTargetRow
          key={candidate.serverId}
          candidate={candidate}
          target={targetsByServer.get(candidate.serverId)}
          disabled={disabled}
          selectable={!selectableServerIds || selectableServerIds.includes(candidate.serverId)}
          isCoordinator={candidate.serverId === coordinatorServerId}
          onToggle={handleToggle}
          onAddModel={handleAddModel}
          onRemoveModel={handleRemoveModel}
          renderExtras={renderTargetExtras}
        />
      ))}
    </>
  );
}

function CrossHostTargetRow({
  candidate,
  target,
  disabled,
  selectable,
  isCoordinator,
  onToggle,
  onAddModel,
  onRemoveModel,
  renderExtras,
}: {
  candidate: CrossHostCandidate;
  target: CrossHostTarget | undefined;
  disabled: boolean;
  selectable: boolean;
  isCoordinator: boolean;
  onToggle: (serverId: string) => void;
  onAddModel: (serverId: string, provider: AgentProvider, model: string) => void;
  onRemoveModel: (serverId: string, ref: OrchestrationModelRef) => void;
  renderExtras?: (serverId: string) => ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const snapshot = useProvidersSnapshot(candidate.serverId, {
    enabled: candidate.selected && candidate.connected && selectable,
  });
  const providers = useMemo(
    () =>
      buildSelectableProviderSelectorProviders(snapshot.entries, {
        selectedProvider: null,
      }),
    [snapshot.entries],
  );
  const models = useMemo(() => target?.models ?? [], [target?.models]);
  const unavailableModels = useMemo(
    () => findUnavailableCrossHostModels(snapshot.entries, models),
    [snapshot.entries, models],
  );
  const unavailableKeys = useMemo(
    () => new Set(unavailableModels.map(formatCrossHostModelRef)),
    [unavailableModels],
  );
  const hasProviders = providers.length > 0;
  const isCatalogLoading = snapshot.isLoading || snapshot.isFetching;
  let statusLabel = t("settings.host.modelOrchestration.crossHost.statusOffline");
  if (candidate.connected) {
    statusLabel = selectable
      ? t("settings.host.modelOrchestration.crossHost.statusOnline")
      : t("settings.host.modelOrchestration.crossHost.approvalRequired");
  }
  // A computer that both plans and works says so instead of listing itself twice.
  const title = isCoordinator
    ? `${candidate.displayName} (${t(
        "settings.host.modelOrchestration.crossHost.coordinatorBadge",
      )})`
    : candidate.displayName;

  const handleToggle = useCallback(
    () => onToggle(candidate.serverId),
    [candidate.serverId, onToggle],
  );
  const handleSelect = useCallback(
    (provider: AgentProvider, model: string) => onAddModel(candidate.serverId, provider, model),
    [candidate.serverId, onAddModel],
  );

  return (
    <>
      <View
        style={[settingsStyles.row, settingsStyles.rowBorder]}
        testID={`cross-host-target-${candidate.serverId}`}
      >
        <Switch
          value={candidate.selected}
          onValueChange={handleToggle}
          disabled={disabled || (!selectable && !candidate.selected)}
          accessibilityLabel={t("settings.host.modelOrchestration.crossHost.enable", {
            host: candidate.displayName,
          })}
          testID={`cross-host-toggle-${candidate.serverId}`}
        />
        <View style={styles.targetRowContent}>
          <Text style={settingsStyles.rowTitle} numberOfLines={1}>
            {title}
          </Text>
          <Text
            style={candidate.connected ? settingsStyles.rowHint : settingsStyles.rowError}
            numberOfLines={1}
          >
            {statusLabel}
          </Text>
        </View>
      </View>
      {candidate.selected
        ? models.map((ref) => (
            <CrossHostModelRow
              key={formatCrossHostModelRef(ref)}
              candidate={candidate}
              model={ref}
              isUnavailable={unavailableKeys.has(formatCrossHostModelRef(ref))}
              disabled={disabled || !selectable}
              onRemove={onRemoveModel}
              indented
            />
          ))
        : null}
      {candidate.selected ? (
        <View style={[settingsStyles.row, settingsStyles.rowBorder, styles.nestedRow]}>
          <View style={settingsStyles.rowContent}>
            <Text style={settingsStyles.rowTitle}>
              {t("settings.host.modelOrchestration.crossHost.addModel")}
            </Text>
            {candidate.connected && !isCatalogLoading && !hasProviders ? (
              <Text style={settingsStyles.rowHint}>
                {t("settings.host.modelOrchestration.crossHost.noProviders", {
                  host: candidate.displayName,
                })}
              </Text>
            ) : null}
            {!candidate.connected ? (
              <Text style={settingsStyles.rowError}>
                {t("settings.host.modelOrchestration.crossHost.offlineHint", {
                  host: candidate.displayName,
                })}
              </Text>
            ) : null}
          </View>
          <CrossHostModelAdder
            candidate={candidate}
            modelsKey={models.map(formatCrossHostModelRef).join(",")}
            providers={providers}
            hasProviders={hasProviders}
            isCatalogLoading={isCatalogLoading}
            disabled={disabled || !selectable}
            onSelect={handleSelect}
          />
        </View>
      ) : null}
      {candidate.selected && renderExtras ? renderExtras(candidate.serverId) : null}
    </>
  );
}

export function CrossHostModelAdder({
  candidate,
  modelsKey,
  providers,
  hasProviders,
  isCatalogLoading,
  disabled,
  onSelect,
}: {
  candidate: CrossHostCandidate;
  modelsKey: string;
  providers: ProviderSelectorProvider[];
  hasProviders: boolean;
  isCatalogLoading: boolean;
  disabled: boolean;
  onSelect: (provider: AgentProvider, model: string) => void;
}): ReactElement | null {
  if (!candidate.connected) return null;
  if (hasProviders) {
    return (
      <CombinedModelSelector
        key={modelsKey}
        providers={providers}
        selectedProvider=""
        selectedModel=""
        onSelect={onSelect}
        isLoading={isCatalogLoading}
        disabled={disabled || isCatalogLoading}
        serverId={candidate.serverId}
        desktopPlacement="bottom-start"
      />
    );
  }
  if (isCatalogLoading) {
    return <LoadingSpinner size={14} color={styles.spinnerColor.color} />;
  }
  return null;
}

export function CrossHostModelRow({
  candidate,
  model,
  display,
  isUnavailable,
  disabled,
  onRemove,
  indented = false,
}: {
  candidate: CrossHostCandidate;
  model: OrchestrationModelRef;
  /** Catalog labels for the model; the raw ids show when the catalog has no entry. */
  display?: { providerLabel: string; modelLabel: string };
  isUnavailable: boolean;
  disabled: boolean;
  onRemove: (serverId: string, ref: OrchestrationModelRef) => void;
  indented?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const key = formatCrossHostModelRef(model);
  const handleRemove = useCallback(
    () => onRemove(candidate.serverId, model),
    [candidate.serverId, model, onRemove],
  );
  return (
    <View
      style={[settingsStyles.row, settingsStyles.rowBorder, indented ? styles.nestedRow : null]}
      testID={`cross-host-model-${candidate.serverId}-${model.provider}-${model.model}`}
    >
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle} numberOfLines={1}>
          {display?.modelLabel ?? model.model}
        </Text>
        <Text
          style={isUnavailable ? settingsStyles.rowError : settingsStyles.rowHint}
          numberOfLines={1}
        >
          {isUnavailable
            ? t("settings.host.modelOrchestration.crossHost.unavailable", {
                model: key,
                host: candidate.displayName,
              })
            : (display?.providerLabel ?? model.provider)}
        </Text>
      </View>
      <Button
        variant="ghost"
        size="sm"
        leftIcon={removeIcon}
        onPress={handleRemove}
        disabled={disabled}
        accessibilityLabel={t("settings.host.modelOrchestration.crossHost.removeModel", {
          model: key,
          host: candidate.displayName,
        })}
        testID={`cross-host-remove-model-${candidate.serverId}-${model.provider}-${model.model}`}
      />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  spinnerColor: {
    color: theme.colors.foregroundMuted,
  },
  /** Content after the leading switch, which is the rail a nested row starts on. */
  targetRowContent: {
    flex: 1,
    marginLeft: theme.spacing[2],
  },
  nestedRow: {
    paddingLeft: CROSS_HOST_NESTED_ROW_INSET,
  },
}));
