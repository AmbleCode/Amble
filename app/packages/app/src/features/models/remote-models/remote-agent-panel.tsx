// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { Text, View } from "react-native";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { DropdownTrigger } from "@/components/ui/dropdown-trigger";
import type { OrchestrateFooter, OrchestratePanelProps } from "@/features/cross-host/orchestrate";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { useHostFeature, useHostFeatureMap, type HostFeatureName } from "@/runtime/host-features";
import {
  useHostRuntimeClient,
  useHostRuntimeConnectionStatuses,
  useHostRuntimeIsConnected,
  useHosts,
} from "@/runtime/host-runtime";
import { useSessionStore, type WorkspaceDescriptor } from "@/stores/session-store";
import { navigateToAgent } from "@/utils/navigate-to-agent";
import { RemoteModelSelector } from "./model-selector";
import { buildRemoteProviderGroups } from "./provider-groups";
import {
  resolveRemoteAgent,
  type RemoteAgentBlocker,
  type RemoteAgentComputer,
  type RemoteAgentSourceStatus,
} from "./remote-agent-source";
import {
  MAX_REMOTE_MODEL_SELECTIONS,
  normalizeRemoteModelRefs,
  remoteModelRefKey,
  toggleRemoteModelSelection,
  type RemoteModelRef,
  type RemoteModelSource,
} from "./selection";
import { countRemoteModelEvent } from "./debug-counters";

interface RemoteModelsClient {
  remoteModels?: {
    getSelections(): Promise<{ selections: unknown[]; sourceProviders?: string[] }>;
    setSelections(input: {
      selections: RemoteModelRef[];
      sourceLabels?: Record<string, string>;
    }): Promise<{ selections: unknown[] }>;
  };
}

interface RemoteAgentCreateClient {
  createAgent(options: {
    config: { provider: string; cwd: string; model: string; modeId?: string };
    workspaceId?: string;
    initialPrompt?: string;
    confirmRemoteAgent?: boolean;
  }): Promise<{ id: string }>;
}

const REMOTE_MODEL_FEATURE = "remoteModels" as HostFeatureName;

function findChatWorkspace(
  descriptors: ReadonlyMap<string, WorkspaceDescriptor> | undefined,
  workspaceId: string | null,
): WorkspaceDescriptor | null {
  if (!descriptors || !workspaceId) return null;
  return descriptors.get(workspaceId) ?? null;
}

type DiscoveryState = RemoteModelSource["discovery"];

function resolveDiscovery(input: {
  failed: boolean;
  supportsSnapshot: boolean;
  isLoading: boolean;
  hasEntries: boolean;
  reported: "ready" | "unavailable";
}): DiscoveryState {
  if (input.failed || !input.supportsSnapshot) return "unavailable";
  if (input.reported === "unavailable") return "unavailable";
  if (input.isLoading && !input.hasEntries) return "loading";
  return "ready";
}

function stateTextKey(status: RemoteAgentSourceStatus) {
  if (status === "ready") return "remoteAgent.state.ready" as const;
  if (status === "loading") return "remoteAgent.state.loading" as const;
  if (status === "offline") return "remoteAgent.state.offline" as const;
  if (status === "unsupported") return "remoteAgent.state.unsupported" as const;
  return "remoteAgent.state.denied" as const;
}

/**
 * The state as a name beside a computer in the picker: one or two words, no
 * sentence. The sentence is the item's description, so a row stays scannable.
 */
function stateSuffixKey(status: RemoteAgentSourceStatus) {
  if (status === "ready") return "remoteAgent.stateSuffix.ready" as const;
  if (status === "loading") return "remoteAgent.stateSuffix.loading" as const;
  if (status === "offline") return "remoteAgent.stateSuffix.offline" as const;
  if (status === "unsupported") return "remoteAgent.stateSuffix.unsupported" as const;
  return "remoteAgent.stateSuffix.denied" as const;
}

/**
 * Why a computer cannot be chosen. Every state but "ready" explains itself; one
 * that is sharing but has no model this computer can run yet is waiting on the
 * save, not on the other computer, so it does not borrow the ready wording.
 */
function unusableReasonKey(computer: RemoteAgentComputer) {
  return computer.status === "ready"
    ? ("remoteAgent.state.noRunnableModel" as const)
    : stateTextKey(computer.status);
}

/**
 * The one unmet requirement, in the copy the person reads. The key is resolved
 * here rather than handed to the shell: the shell renders the string it is
 * given, so a bare key would reach the screen as `remoteAgent.blocked.…`.
 */
function blockedText(blocker: RemoteAgentBlocker | null, t: TFunction): string | null {
  if (blocker === "host-unsupported") return t("remoteAgent.blocked.hostUnsupported");
  if (blocker === "host-disconnected") return t("remoteAgent.blocked.hostDisconnected");
  if (blocker === "no-computer") return t("remoteAgent.blocked.noComputer");
  if (blocker === "no-sharing") return t("remoteAgent.blocked.noSharing");
  if (blocker === "no-task") return t("remoteAgent.blocked.noTask");
  if (blocker === "no-computer-chosen") return t("remoteAgent.blocked.chooseComputer");
  if (blocker === "no-model") return t("remoteAgent.blocked.chooseModel");
  if (blocker === "model-not-saved") return t("remoteAgent.blocked.modelNotSaved");
  return null;
}

function resolveDisabledReason(input: {
  attachmentsUnsupportedReason: string | null;
  blocker: RemoteAgentBlocker | null;
  hasWorkspace: boolean;
  t: TFunction;
}): string | null {
  return (
    input.attachmentsUnsupportedReason ??
    blockedText(input.blocker, input.t) ??
    (input.hasWorkspace ? null : input.t("remoteAgent.noProject"))
  );
}

/**
 * One source computer's model-source state, read from that computer itself.
 *
 * The host's admission list is authoritative: a provider the source does not
 * admit for remote inference is never offered, and a failed discovery stays
 * distinct from an empty catalog.
 */
function RemoteSourceState({
  serverId,
  label,
  supported,
  connected,
  onSource,
}: {
  serverId: string;
  label: string;
  supported: boolean;
  connected: boolean;
  onSource: (source: RemoteModelSource) => void;
}): null {
  const client = useHostRuntimeClient(serverId) as RemoteModelsClient | null;
  const snapshot = useProvidersSnapshot(serverId, { enabled: connected && supported, cwd: null });
  useEffect(() => {
    let active = true;
    const publish = (
      sourceProviders: readonly string[],
      discovery: "ready" | "unavailable" = "ready",
    ): void => {
      if (!active) return;
      const allowed = new Set(sourceProviders);
      onSource({
        id: serverId,
        label,
        connected,
        remoteModelsSupported: supported,
        discovery: resolveDiscovery({
          failed: discovery === "unavailable",
          supportsSnapshot: snapshot.supportsSnapshot,
          isLoading: snapshot.isLoading,
          hasEntries: Boolean(snapshot.entries),
          reported: discovery,
        }),
        providers: (snapshot.entries ?? [])
          .filter((entry) => !String(entry.provider).startsWith("remote-"))
          .map((entry) => ({
            provider: String(entry.provider),
            localEndpointKey: entry.localEndpointKey,
            label: entry.label ?? String(entry.provider),
            remoteEligible: allowed.has(String(entry.provider)),
            enabled: entry.enabled !== false,
            status: String(entry.status),
            models: (entry.models ?? []).map((model) => ({
              id: String(model.id),
              label: model.label ?? String(model.id),
              isSelectable: model.isSelectable !== false,
            })),
          })),
      });
    };
    if (!connected || !supported || !client?.remoteModels) {
      publish([]);
      return () => {
        active = false;
      };
    }
    countRemoteModelEvent("panel.sourceSnapshot.getSelections");
    void client.remoteModels
      .getSelections()
      .then((result) => {
        const admitted = result.sourceProviders ?? [];
        // A computer that admits no provider is not sharing models, and saying
        // otherwise beside an unusable picker is a false claim on screen.
        publish(admitted, admitted.length > 0 ? "ready" : "unavailable");
        return undefined;
      })
      .catch(() => publish([], "unavailable"));
    return () => {
      active = false;
    };
  }, [
    client,
    connected,
    label,
    onSource,
    serverId,
    snapshot.entries,
    snapshot.error,
    snapshot.isLoading,
    snapshot.supportsSnapshot,
    supported,
  ]);
  return null;
}

/** One computer in the picker: its name, then its state as a muted name. */
function ComputerMenuItem({
  computer,
  selected,
  onSelect,
}: {
  computer: RemoteAgentComputer;
  selected: boolean;
  onSelect: (serverId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const handleSelect = useCallback(
    () => onSelect(computer.serverId),
    [computer.serverId, onSelect],
  );
  return (
    <DropdownMenuItem
      selected={selected}
      disabled={!computer.selectable}
      // A state is a state, not a failure: it is named beside the computer and
      // only the blocked ones say why they cannot be chosen.
      description={computer.selectable ? undefined : t(unusableReasonKey(computer))}
      onSelect={handleSelect}
      testID={`remote-agent-computer-${computer.serverId}`}
    >
      {computer.label}
      <Text style={styles.statusSuffix}>{` · ${t(stateSuffixKey(computer.status))}`}</Text>
    </DropdownMenuItem>
  );
}

/**
 * The computer picker. Every other computer is listed with its real state, so an
 * offline or too-old computer is visible and explained instead of missing; only
 * one that can share a model right now is selectable.
 */
function ComputerPicker({
  computers,
  selectedId,
  onSelect,
}: {
  computers: readonly RemoteAgentComputer[];
  selectedId: string | null;
  onSelect: (serverId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const selected = computers.find((computer) => computer.serverId === selectedId) ?? null;
  return (
    <DropdownMenu>
      <DropdownTrigger
        accessibilityRole="button"
        accessibilityLabel={t("remoteAgent.modelFromLabel")}
        testID="remote-agent-computer-trigger"
      >
        {selected?.label ?? t("remoteAgent.chooseComputer")}
      </DropdownTrigger>
      <DropdownMenuContent side="bottom" align="end" width={300}>
        {computers.map((computer) => (
          <ComputerMenuItem
            key={computer.serverId}
            computer={computer}
            selected={computer.serverId === selectedId}
            onSelect={onSelect}
          />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Mode 3 — Remote agent here. A model on another computer drives an agent that
 * works in this computer's project: credentials and inference stay on the source
 * computer and the file tools run here.
 *
 * The panel owns no new creation path. It resolves the host's own remote provider
 * for the chosen computer and model, creates the agent through the same
 * `createAgent` request the composer uses, and navigates with the same helper the
 * cross-host sheet's "Open chat" uses. A model that is not saved on this computer
 * is added through the existing remote-model selection path first, because the
 * host cannot start an agent for a model it has no provider for.
 */
export function RemoteAgentPanel({
  primaryServerId,
  workspaceId,
  task,
  attachmentsUnsupportedReason = null,
  renderFooter,
}: OrchestratePanelProps): ReactElement {
  const { t } = useTranslation();
  const hosts = useHosts();
  const hostIdsKey = useMemo(() => hosts.map((host) => host.serverId).join("\u0000"), [hosts]);
  const sourceIds = useMemo(
    () =>
      (hostIdsKey ? hostIdsKey.split("\u0000") : []).filter((id) => id && id !== primaryServerId),
    [hostIdsKey, primaryServerId],
  );
  const client = useHostRuntimeClient(primaryServerId);
  const executionConnected = useHostRuntimeIsConnected(primaryServerId);
  const executionSupported = useHostFeature(primaryServerId, REMOTE_MODEL_FEATURE);
  const connectionStatus = useHostRuntimeConnectionStatuses(sourceIds);
  const sourceSupport = useHostFeatureMap(sourceIds, REMOTE_MODEL_FEATURE);
  const sourceLabels = useMemo(
    () => Object.fromEntries(hosts.map((host) => [host.serverId, host.label])),
    [hosts],
  );
  const executionSnapshot = useProvidersSnapshot(primaryServerId, {
    enabled: executionConnected && executionSupported,
  });
  const workspaceDescriptors = useSessionStore(
    (state) =>
      state.sessions[primaryServerId]?.workspaces as
        | ReadonlyMap<string, WorkspaceDescriptor>
        | undefined,
  );

  const [sources, setSources] = useState<Record<string, RemoteModelSource>>({});
  const [saved, setSaved] = useState<RemoteModelRef[]>([]);
  const [selectedComputerId, setSelectedComputerId] = useState<string | null>(null);
  const [selectedModelKey, setSelectedModelKey] = useState<string | null>(null);
  const [isSavingSelection, setIsSavingSelection] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const isStartingRef = useRef(false);
  const generationRef = useRef(0);

  const onSource = useCallback((source: RemoteModelSource) => {
    setSources((current) =>
      JSON.stringify(current[source.id]) === JSON.stringify(source)
        ? current
        : { ...current, [source.id]: source },
    );
  }, []);

  // Saved selections come from the execution host: they are the models this
  // computer can actually start an agent with.
  useEffect(() => {
    let active = true;
    const generation = ++generationRef.current;
    const remoteModels = (client as RemoteModelsClient | null)?.remoteModels;
    if (!executionConnected || !executionSupported || !remoteModels) {
      setSaved([]);
      return () => {
        active = false;
      };
    }
    countRemoteModelEvent("panel.saved.getSelections");
    void remoteModels
      .getSelections()
      .then((result) => {
        if (active && generationRef.current === generation) {
          setSaved(normalizeRemoteModelRefs(result.selections));
        }
        return undefined;
      })
      .catch(() => {
        if (active && generationRef.current === generation) setSaved([]);
      });
    return () => {
      active = false;
    };
  }, [client, executionConnected, executionSupported]);

  // A computer that is no longer connected must not stay chosen.
  useEffect(() => {
    setSelectedComputerId((current) => (current && sourceIds.includes(current) ? current : null));
  }, [sourceIds]);

  const sourceList = useMemo(() => Object.values(sources), [sources]);
  const resolutionInput = useMemo(
    () => ({
      primaryServerId,
      hosts,
      connectionStatus,
      sourceSupport,
      sources: sourceList,
      savedSelections: saved,
      hostEntries: executionSnapshot.entries,
      snapshotLoading: executionSnapshot.isLoading,
      executionSupported,
      executionConnected,
      selectedComputerId,
      selectedModelKey,
      hasTask: task.trim().length > 0,
    }),
    [
      connectionStatus,
      executionConnected,
      executionSnapshot.entries,
      executionSnapshot.isLoading,
      executionSupported,
      hosts,
      primaryServerId,
      saved,
      selectedComputerId,
      selectedModelKey,
      sourceList,
      sourceSupport,
      task,
    ],
  );
  const resolution = useMemo(() => resolveRemoteAgent(resolutionInput), [resolutionInput]);

  const computer = resolution.selectedComputer;
  const selectedModel = resolution.selectedModel;
  // A computer's state lives in the picker, beside its name. The panel only
  // speaks up when none of them can be used, and stays quiet while a catalog is
  // still being read — "turn sharing on" would be a lie mid-check.
  const hasUsableComputer = resolution.computers.some((entry) => entry.selectable);
  const isCheckingComputers = resolution.computers.some((entry) => entry.status === "loading");
  // The agent works in the chat's own workspace; there is nothing to choose.
  const workspace = findChatWorkspace(workspaceDescriptors, workspaceId);

  const groups = useMemo(() => {
    if (!computer) return { providers: [], refsByProviderId: new Map() };
    return buildRemoteProviderGroups(
      computer.models.map((model) => ({
        ...model.ref,
        sourceServerLabel: computer.label,
        providerLabel: model.providerLabel,
        modelLabel: model.label,
      })),
    );
  }, [computer]);

  const handleSelectComputer = useCallback((serverId: string) => {
    setSelectedComputerId(serverId);
    setSelectedModelKey(null);
    setFailure(null);
  }, []);

  const handleSelectModel = useCallback(
    (providerId: string, modelId: string) => {
      const ref = groups.refsByProviderId.get(providerId);
      if (!ref) return;
      const next = { ...ref, model: modelId };
      const key = remoteModelRefKey(next);
      setSelectedModelKey(key);
      setFailure(null);
      // A model the host has no provider for cannot start an agent here, so it
      // joins this computer's remote selections through the existing path first.
      const runnable = resolveRemoteAgent({
        ...resolutionInput,
        selectedModelKey: key,
        hasTask: true,
      });
      if (runnable.selectedModel?.providerId || isSavingSelection) return;
      const result = toggleRemoteModelSelection(saved, next, MAX_REMOTE_MODEL_SELECTIONS);
      if (!result.changed) {
        if (result.reason === "limit") setFailure(t("remoteAgent.selectionLimit"));
        return;
      }
      const generation = generationRef.current;
      setIsSavingSelection(true);
      const remoteModels = (client as RemoteModelsClient | null)?.remoteModels;
      if (!remoteModels) {
        setIsSavingSelection(false);
        setFailure(t("remoteAgent.selectionSaveFailed"));
        return;
      }
      void remoteModels
        .setSelections({ selections: result.selection, sourceLabels })
        .then((response) => {
          if (generationRef.current === generation) {
            setSaved(normalizeRemoteModelRefs(response.selections));
          }
          return undefined;
        })
        .catch(() => {
          if (generationRef.current === generation) {
            setSaved(saved);
            setFailure(t("remoteAgent.selectionSaveFailed"));
          }
        })
        .finally(() => {
          if (generationRef.current === generation) setIsSavingSelection(false);
        });
    },
    [client, groups.refsByProviderId, isSavingSelection, resolutionInput, saved, sourceLabels, t],
  );

  // The remote agent is created from a prompt string, so an attachment from this
  // chat has nowhere to travel. The shell's reason wins: the run would otherwise
  // start with the chat's images silently missing.
  const disabledReason = resolveDisabledReason({
    attachmentsUnsupportedReason,
    blocker: resolution.blocker,
    hasWorkspace: workspace !== null,
    t,
  });

  const handleStart = useCallback(() => {
    // Two taps in the same tick must not create two agents.
    if (isStartingRef.current || resolution.providerId === null || !selectedModel) return;
    const createClient = client as unknown as RemoteAgentCreateClient | null;
    if (!createClient) return;
    if (!workspace) {
      setFailure(t("remoteAgent.noProject"));
      return;
    }
    isStartingRef.current = true;
    setIsStarting(true);
    setFailure(null);
    void createClient
      .createAgent({
        config: {
          provider: resolution.providerId,
          cwd: workspace.workspaceDirectory,
          model: selectedModel.ref.model,
          // The remote provider's own mode: build edits through the host gateway.
          modeId: "build",
        },
        workspaceId: workspace.id,
        initialPrompt: task.trim(),
        confirmRemoteAgent: true,
      })
      .then((agent) => {
        navigateToAgent({ serverId: primaryServerId, agentId: agent.id });
        return undefined;
      })
      .catch((error: unknown) => {
        setFailure(error instanceof Error ? error.message : String(error));
      })
      .finally(() => {
        isStartingRef.current = false;
        setIsStarting(false);
      });
  }, [client, primaryServerId, resolution.providerId, selectedModel, t, task, workspace]);

  const footer: OrchestrateFooter = {
    primaryLabel: t("remoteAgent.start"),
    onPrimary: handleStart,
    primaryDisabled: disabledReason !== null || isStarting,
    disabledReason,
    busy: isStarting,
    secondary: null,
    extra: null,
  };

  return (
    <View style={styles.panel} testID="remote-agent-panel">
      <Text style={styles.sectionHeader}>{t("orchestrate.section.models")}</Text>
      <View style={styles.pickerRow} testID="remote-agent-model-from">
        <View style={styles.pickerLabel}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {t("remoteAgent.modelFromLabel")}
          </Text>
          <Text style={styles.hint} numberOfLines={3}>
            {t("remoteAgent.modelFromHint")}
          </Text>
        </View>
        {resolution.computers.length > 0 ? (
          <ComputerPicker
            computers={resolution.computers}
            selectedId={selectedComputerId}
            onSelect={handleSelectComputer}
          />
        ) : (
          <Text style={styles.hint} testID="remote-agent-no-computer">
            {t("remoteAgent.noOtherComputer")}
          </Text>
        )}
      </View>

      {sourceIds.map((serverId) => {
        const host = hosts.find((entry) => entry.serverId === serverId);
        if (!host) return null;
        return (
          <RemoteSourceState
            key={serverId}
            serverId={serverId}
            label={host.label}
            connected={connectionStatus.get(serverId) === "online"}
            supported={sourceSupport.get(serverId) === true}
            onSource={onSource}
          />
        );
      })}

      {resolution.computers.length > 0 && !hasUsableComputer && !isCheckingComputers ? (
        <Text style={styles.hint} testID="remote-agent-no-usable-computer">
          {t("remoteAgent.noUsableComputer")}
        </Text>
      ) : null}

      {computer && computer.models.length > 0 ? (
        <View style={styles.addRow} testID="remote-agent-model-picker">
          <RemoteModelSelector
            providers={groups.providers}
            selectedKeys={new Set(selectedModelKey ? [selectedModelKey] : [])}
            selectedCount={selectedModelKey ? 1 : 0}
            maxSelections={MAX_REMOTE_MODEL_SELECTIONS}
            singleSelect
            triggerLabel={selectedModel ? selectedModel.label : t("remoteAgent.chooseModelHint")}
            disabled={isSavingSelection}
            onToggle={handleSelectModel}
          />
        </View>
      ) : null}

      <Text style={styles.hint} testID="remote-agent-capability-note">
        {t("remoteAgent.capabilityNote")}
      </Text>
      {isSavingSelection ? (
        <Text style={styles.hint} testID="remote-agent-saving-selection">
          {t("remoteAgent.savingSelection")}
        </Text>
      ) : null}
      {failure ? (
        <Text style={styles.error} accessibilityRole="alert" testID="remote-agent-failure">
          {failure}
        </Text>
      ) : null}

      {renderFooter(footer)}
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
  rowTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  hint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  error: {
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.sm,
  },
  pickerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minHeight: 44,
  },
  pickerLabel: {
    flex: 1,
    minWidth: 0,
  },
  // The state beside a computer's name in the picker: same sentence, quieter.
  statusSuffix: {
    color: theme.colors.foregroundMuted,
  },
  addRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  triggerText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
  },
}));
