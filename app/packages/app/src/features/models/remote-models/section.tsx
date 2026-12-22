import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Text, View } from "react-native";
import AlertTriangle from "lucide-react-native/icons/triangle-alert";
import Check from "lucide-react-native/icons/check";
import X from "lucide-react-native/icons/x";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { Button } from "@/components/ui/button";
import { getProviderIcon } from "@/components/provider-icons";
import { settingsStyles } from "@/styles/settings";
import { HostPermissionsLink } from "@/features/safety/permissions-settings";
import { HostRemoteAccessPolicy } from "@/features/remote-routes/host-remote-access-policy";
import { useSessionStore } from "@/stores/session-store";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { useHostFeature, useHostFeatureMap, type HostFeatureName } from "@/runtime/host-features";
import {
  useHostRuntimeClient,
  useHostRuntimeConnectionStatuses,
  useHostRuntimeIsConnected,
  useHosts,
} from "@/runtime/host-runtime";
import {
  describeRemoteComputer,
  describeSelectionHealth,
  summarizeRemoteComputer,
  type RemoteComputerState,
  type RemoteComputerSummary,
  type RemoteSelectionHealth,
} from "./computer-cards";
import { RemoteComputerCard } from "./computer-card";
import { ModelLendingSection } from "./lending-section";
import { ProviderRestrictedTag, ProviderRestrictionsWarning } from "./provider-restrictions";
import { useRemoteModelFailures, describeBorrowedFailure } from "./failure-state";
import { buildRemoteProviderGroups, type RemoteProviderRef } from "./provider-groups";
import {
  collectSelectableModels,
  normalizeRemoteModelRefs,
  remoteModelRefKey,
  resolveRemoteModelSelections,
  toggleRemoteModelSelection,
  type RemoteModelRef,
  type RemoteModelSource,
  type ResolvedRemoteModelRef,
  type SelectableRemoteModel,
  MAX_REMOTE_MODEL_SELECTIONS,
} from "./selection";
import { countRemoteModelEvent } from "./debug-counters";

const INTRO =
  "Use models running on your other computers or share this computer's models; work and files stay on the computer doing the work, while instructions and any file contents the model reads go to the computer running the model.";

const SHARED_MODEL_CAPABILITIES = ["models"] as const;

function savedComputerLabels(providers: unknown): Record<string, string> {
  const labels: Record<string, string> = {};
  if (!providers || typeof providers !== "object") return labels;
  for (const provider of Object.values(providers)) {
    if (!provider || typeof provider !== "object") continue;
    const definition = provider as {
      label?: unknown;
      remoteModel?: RemoteModelRef;
      remoteModels?: RemoteModelRef[];
    };
    const label = typeof definition.label === "string" ? definition.label.trim() : "";
    if (!label) continue;
    for (const ref of [definition.remoteModel, ...(definition.remoteModels ?? [])]) {
      if (ref?.sourceServerId && label !== ref.sourceServerId) labels[ref.sourceServerId] = label;
    }
  }
  return labels;
}

interface RemoteModelsClient {
  remoteModels?: {
    getSelections(): Promise<{ selections: unknown[]; sourceProviders?: string[] }>;
    setSelections(input: {
      selections: RemoteModelRef[];
      sourceLabels?: Record<string, string>;
    }): Promise<{ selections: unknown[] }>;
  };
}

function RemoteSourceSnapshot({
  serverId,
  label,
  supported,
  onSource,
}: {
  serverId: string;
  label: string;
  supported: boolean;
  onSource: (source: RemoteModelSource) => void;
}) {
  const connected = useHostRuntimeIsConnected(serverId);
  const client = useHostRuntimeClient(serverId) as RemoteModelsClient | null;
  const snapshot = useProvidersSnapshot(serverId, { enabled: connected && supported, cwd: null });
  useEffect(() => {
    let active = true;
    const publish = (
      sourceProviders: readonly string[],
      discovery: "loading" | "ready" | "unavailable" = "ready",
    ) => {
      if (!active) return;
      const allowed = new Set(sourceProviders);
      let sourceDiscovery = discovery;
      if (discovery === "unavailable" || snapshot.error || !snapshot.supportsSnapshot)
        sourceDiscovery = "unavailable";
      else if (snapshot.isLoading && !snapshot.entries) sourceDiscovery = "loading";
      onSource({
        id: serverId,
        label,
        connected,
        remoteModelsSupported: supported,
        discovery: sourceDiscovery,
        providers: (snapshot.entries ?? [])
          .filter((entry) => !String(entry.provider).startsWith("remote-"))
          .map((entry) => ({
            provider: String(entry.provider),
            localEndpointKey: entry.localEndpointKey,
            label: entry.label ?? String(entry.provider),
            remoteEligible: allowed.has(String(entry.provider)),
            enabled: entry.enabled !== false,
            status: String(entry.status),
            source:
              typeof (entry as { source?: unknown }).source === "string"
                ? (entry as { source: string }).source
                : undefined,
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
    countRemoteModelEvent("section.sourceSnapshot.getSelections");
    void client.remoteModels
      .getSelections()
      .then((result) => {
        publish(result.sourceProviders ?? []);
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

const ThemedProviderIcon = withUnistyles(
  ({ provider, serverId, color }: { provider: string; serverId: string; color: string }) => {
    const Icon = getProviderIcon(provider, serverId);
    return <Icon size={20} color={color} />;
  },
  (theme) => ({ color: theme.colors.foregroundMuted }),
);

// A quiet confirmation, so a working model does not carry a status pill.
const ThemedReadyCheck = withUnistyles(Check, (theme) => ({
  color: theme.colors.foregroundMuted,
}));

// One glyph per status tone, each using the same token `<StatusBadge>` uses for
// that variant, so the word and the pill never disagree.
const successGlyph = withUnistyles(AlertTriangle, (theme) => ({
  color: theme.colors.statusSuccess,
}));
const warningGlyph = withUnistyles(AlertTriangle, (theme) => ({
  color: theme.colors.statusWarning,
}));
const dangerGlyph = withUnistyles(AlertTriangle, (theme) => ({
  color: theme.colors.statusDanger,
}));
const mutedGlyph = withUnistyles(AlertTriangle, (theme) => ({
  color: theme.colors.foregroundMuted,
}));

const statusGlyphs = {
  success: successGlyph,
  warning: warningGlyph,
  error: dangerGlyph,
  muted: mutedGlyph,
} as const;

const statusText = StyleSheet.create((theme) => ({
  success: { color: theme.colors.statusSuccess },
  warning: { color: theme.colors.statusWarning },
  error: { color: theme.colors.statusDanger },
  muted: { color: theme.colors.foregroundMuted },
}));

/** A state in words, with a glyph beside it so colour is never the only signal. */
function InUseStatus({ health }: { health: RemoteSelectionHealth }) {
  const Glyph = statusGlyphs[health.tone];
  return (
    <View style={styles.inUseStatus}>
      <Glyph size={12} />
      <Text style={[settingsStyles.rowHint, statusText[health.tone]]}>{health.label}</Text>
    </View>
  );
}

/**
 * One model in use. A saved choice stays listed while its computer is away, so
 * the row names the condition in words (with a glyph, never colour alone) and
 * can always be removed.
 */
function RemoteModelRow({
  selection,
  model,
  computerLabel,
  health,
  saving,
  onRemove,
}: {
  selection: ResolvedRemoteModelRef;
  model?: SelectableRemoteModel;
  computerLabel: string;
  health: RemoteSelectionHealth;
  saving: boolean;
  onRemove: (ref: RemoteModelRef) => void;
}) {
  const modelLabel = model?.modelLabel ?? selection.model;
  const ready = health.label === "Ready";
  const handleRemove = useCallback(() => onRemove(selection), [onRemove, selection]);
  return (
    <View style={settingsStyles.row} testID={`remote-model-in-use-${remoteModelRefKey(selection)}`}>
      <View style={styles.inUseGlyph}>
        <ThemedProviderIcon provider={selection.provider} serverId={selection.sourceServerId} />
      </View>
      <View style={settingsStyles.rowContent}>
        <View style={styles.inUseTitle}>
          <Text
            style={[settingsStyles.rowTitle, styles.inUseName]}
            numberOfLines={1}
            accessibilityLabel={`${modelLabel} from ${computerLabel}`}
          >
            {modelLabel}
          </Text>
          {ready ? (
            <View
              style={styles.inUseCheck}
              accessible
              accessibilityLabel="Ready"
              testID={`remote-model-in-use-ready-${remoteModelRefKey(selection)}`}
            >
              <ThemedReadyCheck size={14} />
            </View>
          ) : null}
        </View>
        {ready ? null : <InUseStatus health={health} />}
        {health.reason ? <Text style={settingsStyles.rowHint}>{health.reason}</Text> : null}
        <ProviderRestrictedTag
          provider={selection.provider}
          providerLabel={model?.providerLabel ?? selection.provider}
        />
      </View>
      <Button
        size="md"
        variant="ghost"
        leftIcon={X}
        onPress={handleRemove}
        disabled={saving}
        style={styles.inUseRemove}
        accessibilityLabel={`Stop using ${modelLabel} from ${computerLabel}`}
        testID={`remote-model-in-use-remove-${remoteModelRefKey(selection)}`}
      />
    </View>
  );
}

/** The one reason this section cannot show its choices, in the order it matters. */
function unavailableMessage(input: {
  connected: boolean;
  executionSupportsRemoteModels: boolean;
  loaded: boolean;
}): string {
  if (!input.connected) return "Connect to this computer to use models from other computers.";
  if (!input.executionSupportsRemoteModels) {
    return "Update this computer to use models from other computers.";
  }
  return "Remote model choices are unavailable. Reconnect and try again.";
}

/**
 * A structural label above a group of cards, in the same tier other settings
 * sub-headings use: foreground at the medium weight, not a muted section title.
 */
function SubHeading({ title, testID }: { title: string; testID?: string }) {
  return (
    <Text style={styles.subHeading} testID={testID}>
      {title}
    </Text>
  );
}

export function RemoteModelsSection({ serverId }: { serverId: string }) {
  const hosts = useHosts();
  const client = useHostRuntimeClient(serverId) as RemoteModelsClient | null;
  const connected = useHostRuntimeIsConnected(serverId);
  const executionSupportsRemoteModels = useHostFeature(serverId, "remoteModels" as HostFeatureName);
  const executionSupportsRemoteTerminalTools = useHostFeature(
    serverId,
    "remoteModelTerminalTools" as HostFeatureName,
  );
  const lendingSupported = useHostFeature(serverId, "modelLending" as HostFeatureName);
  const canManage = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const sessions = useSessionStore((state) => state.sessions);
  const failures = useRemoteModelFailures((state) => state.bySource);
  const { config } = useDaemonConfig(serverId, ["providers"]);
  const sourceIds = useMemo(() => hosts.map((host) => host.serverId), [hosts]);
  const sourceIdsKey = sourceIds.join("\u0000");
  // The execution host saves sourceLabels as remote provider labels. Keep those
  // names when a computer is offline or has been removed from the local list.
  const savedLabels = useMemo(() => savedComputerLabels(config?.providers), [config?.providers]);
  const sourceLabels = useMemo(() => {
    const labels = { ...savedLabels };
    for (const host of hosts) {
      const label = host.label?.trim();
      if (label && label !== host.serverId) labels[host.serverId] = label;
    }
    return labels;
  }, [hosts, savedLabels]);
  const sourceSupport = useHostFeatureMap(sourceIds, "remoteModels" as HostFeatureName);
  const statuses = useHostRuntimeConnectionStatuses(sourceIds);
  const [sources, setSources] = useState<Record<string, RemoteModelSource>>({});
  const [saved, setSaved] = useState<RemoteModelRef[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const generationRef = useRef(0);

  useEffect(() => {
    setSources((current) => {
      const validIds = new Set(sourceIdsKey ? sourceIdsKey.split("\u0000") : []);
      return Object.fromEntries(Object.entries(current).filter(([id]) => validIds.has(id)));
    });
  }, [sourceIdsKey]);

  useEffect(() => {
    let active = true;
    const generation = ++generationRef.current;
    setSaved([]);
    setLoaded(false);
    setSaving(false);
    if (!connected || !executionSupportsRemoteModels || !client?.remoteModels)
      return () => {
        active = false;
        generationRef.current += 1;
      };
    countRemoteModelEvent("section.saved.getSelections");
    void client.remoteModels
      .getSelections()
      .then((result) => {
        if (active && generationRef.current === generation) {
          setSaved(normalizeRemoteModelRefs(result.selections));
          setLoaded(true);
        }
        return undefined;
      })
      .catch(() => {
        if (active && generationRef.current === generation) {
          setLoaded(false);
          Alert.alert(
            "Remote model settings",
            "Remote model selections are unavailable right now.",
          );
        }
      });
    return () => {
      active = false;
      generationRef.current += 1;
    };
  }, [serverId, client, connected, executionSupportsRemoteModels]);

  const onSource = useCallback((source: RemoteModelSource) => {
    setSources((current) =>
      JSON.stringify(current[source.id]) === JSON.stringify(source)
        ? current
        : { ...current, [source.id]: source },
    );
  }, []);
  const sourceList = useMemo(() => Object.values(sources), [sources]);
  const available = useMemo(
    () => collectSelectableModels(sourceList, serverId),
    [serverId, sourceList],
  );
  const resolved = useMemo(
    () => resolveRemoteModelSelections(saved, available),
    [available, saved],
  );
  const availableByKey = useMemo(
    () => new Map(available.map((model) => [remoteModelRefKey(model), model])),
    [available],
  );
  const selectedKeys = useMemo(() => new Set(saved.map(remoteModelRefKey)), [saved]);

  const updateSelection = useCallback(
    async (ref: RemoteModelRef) => {
      if (!client?.remoteModels || saving) return;
      const generation = generationRef.current;
      const result = toggleRemoteModelSelection(saved, ref);
      if (!result.changed) return;
      setSaved(result.selection);
      setSaving(true);
      try {
        const response = await client.remoteModels.setSelections({
          selections: result.selection,
          sourceLabels,
        });
        if (generationRef.current === generation) {
          setSaved(normalizeRemoteModelRefs(response.selections));
        }
      } catch {
        if (generationRef.current === generation) {
          setSaved(saved);
          Alert.alert("Remote model settings", "Remote model selections could not be saved.");
        }
      } finally {
        if (generationRef.current === generation) setSaving(false);
      }
    },
    [client, saved, saving, sourceLabels],
  );

  const toggleFromGroups = useCallback(
    (
      refsByProviderId: ReadonlyMap<string, RemoteProviderRef>,
      providerId: string,
      modelId: string,
    ) => {
      const ref = refsByProviderId.get(providerId);
      if (!ref) return;
      const selection = { ...ref, model: modelId };
      const key = remoteModelRefKey(selection);
      const isSelected = saved.some((candidate) => remoteModelRefKey(candidate) === key);
      if (!isSelected && saved.length >= MAX_REMOTE_MODEL_SELECTIONS) {
        Alert.alert(
          "Remote model settings",
          `You can select up to ${MAX_REMOTE_MODEL_SELECTIONS} models.`,
        );
        return;
      }
      void updateSelection(selection);
    },
    [saved, updateSelection],
  );

  const pairedHosts = useMemo(
    () => hosts.filter((host) => host.serverId !== serverId),
    [hosts, serverId],
  );
  // A removed pairing may still have saved selections. Keep a card so those
  // choices remain named and removable instead of falling back to a raw row.
  const cardIds = useMemo(() => {
    const ids = pairedHosts.map((host) => host.serverId);
    const known = new Set(ids);
    for (const ref of saved) {
      if (ref.sourceServerId !== serverId && !known.has(ref.sourceServerId)) {
        ids.push(ref.sourceServerId);
        known.add(ref.sourceServerId);
      }
    }
    return ids;
  }, [pairedHosts, saved, serverId]);
  // One card per paired computer, followed by saved choices from unpaired ones.
  const computerCards = useMemo(
    () =>
      cardIds.map((sourceId) => {
        const host = pairedHosts.find((candidate) => candidate.serverId === sourceId);
        const label = sourceLabels[sourceId] ?? sourceId;
        const source = sources[sourceId];
        const online = host !== undefined && statuses.get(sourceId) === "online";
        const supported = sourceSupport.get(sourceId) === true;
        const summary: RemoteComputerSummary = summarizeRemoteComputer(source, serverId);
        const state: RemoteComputerState = host
          ? describeRemoteComputer({
              online,
              supported,
              source,
              summary,
              notOwner:
                sessions[sourceId]?.serverInfo?.permissions?.includes("daemon.manage") === false,
              computerLabel: label,
            })
          : {
              status: "not-paired",
              label: "Not paired",
              tone: "warning",
              hint: "Pair this computer again to refresh its models",
              canChooseModels: false,
            };
        return {
          serverId: sourceId,
          label,
          platform: host?.platform,
          online,
          supported,
          summary,
          groups: buildRemoteProviderGroups(summary.selectable),
          state,
        };
      }),
    [cardIds, pairedHosts, serverId, sourceLabels, sources, sourceSupport, statuses, sessions],
  );

  const sourceSnapshots = sourceIds.map((sourceId) => {
    if (sourceId === serverId) return null;
    const host = hosts.find((candidate) => candidate.serverId === sourceId);
    if (!host) return null;
    return (
      <RemoteSourceSnapshot
        key={sourceId}
        serverId={sourceId}
        label={host.label}
        supported={sourceSupport.get(sourceId) === true && statuses.get(sourceId) === "online"}
        onSource={onSource}
      />
    );
  });

  const ready = connected && executionSupportsRemoteModels && loaded;
  const inUse = resolved.map((selection) => {
    const sourceId = selection.sourceServerId;
    return {
      selection,
      model: availableByKey.get(remoteModelRefKey(selection)),
      computerLabel: sourceLabels[sourceId] ?? sourceId,
      health: describeSelectionHealth({
        available: selection.available,
        online: statuses.get(sourceId) === "online",
        supported: sourceSupport.get(sourceId) === true,
        discovery: sources[sourceId]?.discovery,
      }),
    };
  });

  return (
    <>
      {sourceSnapshots}
      <SettingsSection title="Models across computers" testID="remote-models-section">
        <ProviderRestrictionsWarning testID="remote-models-restrictions-warning" />
        <Text style={styles.introText}>{INTRO}</Text>
        <View style={styles.group}>
          <SubHeading title="Use models from other computers" testID="remote-models-uses-heading" />
          {ready ? (
            <View style={styles.group} testID="remote-model-in-use">
              <View>
                <Text style={styles.cardLabel}>
                  In use on this computer ({saved.length}
                  {saved.length >= MAX_REMOTE_MODEL_SELECTIONS - 4
                    ? ` of ${MAX_REMOTE_MODEL_SELECTIONS}`
                    : ""}
                  )
                </Text>
                {saved.length === 0 ? (
                  <Text style={settingsStyles.rowHint}>No models chosen yet.</Text>
                ) : null}
              </View>
              {pairedHosts.length === 0 ? (
                <View style={[settingsStyles.card, settingsStyles.row]}>
                  <Text style={settingsStyles.rowHint}>
                    No other computers paired. Pair another computer to use its models.
                  </Text>
                </View>
              ) : null}
              {computerCards.map(
                ({
                  serverId: sourceId,
                  label,
                  platform,
                  online,
                  supported,
                  summary,
                  groups,
                  state,
                }) => (
                  <RemoteComputerCard
                    key={sourceId}
                    serverId={sourceId}
                    terminalToolsAvailable={executionSupportsRemoteTerminalTools}
                    label={label}
                    platform={platform}
                    online={online}
                    supported={supported}
                    summary={summary}
                    state={state}
                    providers={groups.providers}
                    refsByProviderId={groups.refsByProviderId}
                    selectedKeys={selectedKeys}
                    selectedCount={saved.length}
                    selectedModelCount={
                      inUse.filter((entry) => entry.selection.sourceServerId === sourceId).length
                    }
                    saving={saving}
                    onToggleModel={toggleFromGroups}
                    borrowedFailure={
                      state.canChooseModels && failures[sourceId]
                        ? describeBorrowedFailure(failures[sourceId], label)
                        : undefined
                    }
                  >
                    {inUse
                      .filter((entry) => entry.selection.sourceServerId === sourceId)
                      .map(({ selection, model, computerLabel, health }) => (
                        <View key={remoteModelRefKey(selection)} style={settingsStyles.rowBorder}>
                          <RemoteModelRow
                            selection={selection}
                            model={model}
                            computerLabel={computerLabel}
                            health={health}
                            saving={saving}
                            onRemove={updateSelection}
                          />
                        </View>
                      ))}
                  </RemoteComputerCard>
                ),
              )}
            </View>
          ) : (
            <View style={[settingsStyles.card, settingsStyles.row]}>
              <Text style={settingsStyles.rowHint}>
                {unavailableMessage({ connected, executionSupportsRemoteModels, loaded })}
              </Text>
            </View>
          )}
        </View>

        <View style={styles.groupSpaced}>
          <SubHeading title="Share this computer's models" testID="remote-models-sharing-heading" />
          <HostRemoteAccessPolicy
            serverId={serverId}
            hostLabel={sourceLabels[serverId] ?? "This computer"}
            capabilities={SHARED_MODEL_CAPABILITIES}
            variant="models-sharing"
          />
          <HostPermissionsLink serverId={serverId} capability="models" hideLabel />
          {lendingSupported && canManage ? (
            <ModelLendingSection key={serverId} serverId={serverId} />
          ) : null}
        </View>
      </SettingsSection>
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  // A group owns the gap between its cards; the section only spaces groups.
  group: { gap: theme.spacing[3] },
  groupSpaced: { marginTop: theme.spacing[2], gap: theme.spacing[3] },
  // The structural-label tier: foreground at the medium weight, like every other
  // settings sub-heading. A muted section-title weight disappears in dark.
  subHeading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  introText: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base },
  cardLabel: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  inUseGlyph: { width: 20, alignItems: "center", marginRight: theme.spacing[3] },
  inUseTitle: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  inUseName: { flexShrink: 1, minWidth: 0 },
  inUseStatus: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  inUseCheck: { flexShrink: 0 },
  // A 44pt target for the removal, pulled back onto the row's right rail.
  inUseRemove: { marginRight: -theme.spacing[3] },
}));
