import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import type { SlackAgentConnectionStatus } from "@getpaseo/protocol/slack-agent";
import type {
  BotSlackBinding,
  BotWorkflowsRequest,
  BotWorkflowsResult,
} from "@getpaseo/protocol/bot-workflows";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import { getHostRuntimeStore, isHostRuntimeConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { confirmDialog } from "@/utils/confirm-dialog";
import { effectiveBotsPolicy, type Dot, type DotsData } from "../model";
import { styles } from "../styles";
import { BotsSlackToolsReview } from "../slack-tools";
import { ChannelRoomEditor, roomChoices } from "../../../chat-agents/channel-rooms";

interface BotsWorkflowsClient {
  botWorkflows(request: BotWorkflowsRequest): Promise<BotWorkflowsResult>;
}
function supportsClient(value: unknown): value is BotsWorkflowsClient {
  return !!value && typeof Reflect.get(value as object, "botWorkflows") === "function";
}
type Loaded = BotWorkflowsResult & { connections: SlackAgentConnectionStatus[] };

function useBotsSlackAssociation({
  serverId,
  data,
  dot,
}: {
  serverId: string;
  data: DotsData;
  dot: Dot | null;
}) {
  const size: "md" | "sm" = useIsCompactFormFactor() ? "md" : "sm";
  const info = useSessionStore((state) => state.sessions[serverId]?.serverInfo);
  const supported = !!info?.features && Reflect.get(info.features, "botWorkflows") === true;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [choice, setChoice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const pending = useRef(false);
  const current = useRef({ alive: true, serverId, data, dot });
  current.current = { ...current.current, serverId, data, dot };
  useEffect(() => {
    current.current.alive = true;
    return () => {
      current.current.alive = false;
    };
  }, []);
  const enabled = !!dot && effectiveBotsPolicy(data, dot).connectedApps;
  const options =
    loaded?.connections
      .filter(
        (connection) =>
          connection.enabled && connection.chatEnabled && connection.provider === "claude",
      )
      .flatMap((connection) =>
        connection.channels
          .filter((channel) => channel.projectId === null)
          .map((channel) => ({
            id: JSON.stringify([connection.connectionId, channel.channelId]),
            value: JSON.stringify([connection.connectionId, channel.channelId]),
            label: channel.channelId.startsWith("D")
              ? `${connection.teamId} / Direct message (${channel.channelId})`
              : `${connection.teamId} / ${channel.channelId}`,
            connectionId: connection.connectionId,
            channelId: channel.channelId,
          })),
      ) ?? [];
  const selected = options.find((option) => option.value === choice);
  const binding =
    selected &&
    loaded?.bindings.find(
      (entry) =>
        entry.connectionId === selected.connectionId && entry.channelId === selected.channelId,
    );
  const selectedRecovery =
    selected &&
    loaded?.recovery?.find(
      (entry) =>
        entry.connectionId === selected.connectionId && entry.channelId === selected.channelId,
    );
  const sameContext = useCallback(
    (expected: Dot | null) =>
      current.current.alive &&
      current.current.serverId === serverId &&
      current.current.dot?.id === expected?.id,
    [serverId],
  );
  const client = useCallback(() => {
    const runtime = getHostRuntimeStore();
    const value = runtime.getClient(serverId);
    if (
      !supported ||
      !supportsClient(value) ||
      !isHostRuntimeConnected(runtime.getSnapshot(serverId))
    )
      throw new Error("BOT_WORKFLOWS_UNAVAILABLE");
    return value;
  }, [serverId, supported]);
  const operate = useCallback(
    async (operation: () => Promise<void>) => {
      if (pending.current) return;
      pending.current = true;
      setBusy(true);
      setFeedback("");
      try {
        await operation();
      } catch (error) {
        if (sameContext(dot)) {
          const code =
            error instanceof Error && /^BOT_WORKFLOWS_[A-Z_]+$/.test(error.message)
              ? error.message
              : "BOT_WORKFLOWS_UNAVAILABLE";
          setFeedback(
            `Slack could not be updated. Refresh its saved state and recovery status before another change. (${code})`,
          );
        }
      } finally {
        pending.current = false;
        if (sameContext(dot)) setBusy(false);
      }
    },
    [sameContext, dot],
  );
  const refresh = useCallback(
    () =>
      void operate(async () => {
        const host = client();
        const [status, result] = await Promise.all([
          host.listSlackAgentConnections(),
          host.botWorkflows({ action: "list_slack" }),
        ]);
        if (!sameContext(dot) || client() !== host) return;
        setLoaded({ connections: status.connections, ...result });
        setUncertain(false);
      }),
    [operate, client, sameContext, dot],
  );
  const share = useCallback(
    () =>
      void operate(async () => {
        if (!dot || !selected || !enabled || uncertain || selectedRecovery) return;
        const host = client();
        const snapshot = { dotId: dot.id, name: dot.name, instructions: dot.instructions };
        if (
          !(await confirmDialog({
            title: "Share specialist instructions with Slack?",
            message: `Share ${dot.name}'s displayed name and instructions with this approved Slack channel. Pages and Amble web conversations are excluded. Use a new Slack thread after changing the association.`,
            confirmLabel: "Share specialist",
            destructive: false,
          }))
        )
          return;
        const latestDot = current.current.dot;
        if (
          !latestDot ||
          !sameContext(dot) ||
          latestDot.instructions !== snapshot.instructions ||
          latestDot.name !== snapshot.name ||
          !effectiveBotsPolicy(current.current.data, latestDot).connectedApps ||
          client() !== host
        )
          return;
        // Revision comparison makes an unknown write inspectable and prevents replacement
        // of someone else's newer association. Nothing is automatically retried.
        try {
          const result = await host.botWorkflows({
            action: "bind_slack",
            connectionId: selected.connectionId,
            channelId: selected.channelId,
            specialist: snapshot,
            expectedRevision: binding?.revision ?? 0,
          });
          if (sameContext(dot) && client() === host) {
            setLoaded((value) => (value ? { ...value, ...result } : value));
            setFeedback("Specialist saved. Start a new Slack thread in the selected channel.");
          }
        } catch {
          if (sameContext(dot)) setUncertain(true);
          throw new Error("BOT_WORKFLOWS_OUTCOME_UNKNOWN");
        }
      }),
    [operate, dot, selected, enabled, uncertain, selectedRecovery, client, sameContext, binding],
  );
  const pause = useCallback(
    (value: BotSlackBinding) =>
      void operate(async () => {
        const host = client();
        try {
          const result = await host.botWorkflows({
            action: "pause_slack",
            connectionId: value.connectionId,
            channelId: value.channelId,
            expectedRevision: value.revision,
          });
          if (sameContext(dot) && client() === host)
            setLoaded((previous) => (previous ? { ...previous, ...result } : previous));
        } catch {
          if (sameContext(dot)) setUncertain(true);
          throw new Error("BOT_WORKFLOWS_OUTCOME_UNKNOWN");
        }
      }),
    [operate, client, sameContext, dot],
  );
  const recover = useCallback(
    (connectionId: string, channelId: string, revision: number, retire = false) =>
      void operate(async () => {
        const host = client();
        if (
          retire &&
          !(await confirmDialog({
            title: "Pause and retire these Bots thread associations?",
            message:
              "Stop active Bots jobs in this channel and retire its saved conversation and uncertain-creation associations. Amble conversations, Slack thread mappings and run receipts remain. You can share a specialist again on this same channel, using a new Slack thread; retired threads stay blocked.",
            confirmLabel: "Pause and retire associations",
            destructive: true,
          }))
        )
          return;
        if (!sameContext(dot) || client() !== host) return;
        try {
          const result = await host.botWorkflows({
            action: retire ? "retire_slack" : "recover_slack",
            connectionId,
            channelId,
            expectedRevision: revision,
          });
          if (sameContext(dot) && client() === host) {
            setLoaded((previous) => (previous ? { ...previous, ...result } : previous));
            setUncertain(false);
            setFeedback(
              retire
                ? "Associations retired and the channel paused. Share a specialist again and start a new Slack thread when ready."
                : "The paused state is saved. Previous thread revisions remain blocked.",
            );
          }
        } catch {
          if (sameContext(dot)) setUncertain(true);
          throw new Error("BOT_WORKFLOWS_OUTCOME_UNKNOWN");
        }
      }),
    [operate, client, sameContext, dot],
  );
  const selectedDisplay = useMemo(() => (selected ? { label: selected.label } : null), [selected]);
  const toolSaved = useCallback((value: BotSlackBinding) => {
    setLoaded((old) =>
      old
        ? {
            ...old,
            bindings: [
              ...old.bindings.filter(
                (row) =>
                  row.connectionId !== value.connectionId || row.channelId !== value.channelId,
              ),
              value,
            ],
          }
        : old,
    );
  }, []);
  return {
    serverId,
    data,
    toolSaved,
    supported,
    size,
    loaded,
    choice,
    busy,
    feedback,
    uncertain,
    enabled,
    options,
    selected,
    binding,
    selectedRecovery,
    selectedDisplay,
    setChoice,
    refresh,
    share,
    pause,
    recover,
    dot,
  };
}

type SlackAssociationState = ReturnType<typeof useBotsSlackAssociation>;
function bindingStatus(uncertain: boolean, recovery: boolean, enabled: boolean): string {
  if (uncertain) return "Refresh required";
  if (recovery) return "Recovery required";
  return enabled ? "Active" : "Paused";
}

export function BotsSlackAssociation(props: Parameters<typeof useBotsSlackAssociation>[0]) {
  const state = useBotsSlackAssociation(props);
  const { supported, size, busy, refresh, uncertain, feedback, enabled } = state;
  if (!supported)
    return (
      <Text style={styles.muted}>
        Bots specialist association is unavailable on this computer. Existing Slack setup remains
        below. (BOT_WORKFLOWS_UNAVAILABLE)
      </Text>
    );
  return (
    <View style={styles.item} testID="bot-slack-association">
      <Text style={styles.title}>Slack specialist</Text>
      <Text style={styles.muted}>
        Share the specialist name and instructions with an already approved channel. Slack keeps its
        private conversations, grant checks and turn receipts.
      </Text>
      {!enabled && (
        <Text style={styles.muted}>
          Allow Connected apps in Bots and specialist settings before sharing instructions.
        </Text>
      )}
      <Button size={size} variant="outline" disabled={busy} onPress={refresh}>
        Refresh approved channels
      </Button>
      <SlackAssociationDetails state={state} />
      {uncertain && (
        <Text style={styles.error}>
          The save result is uncertain. Refresh approved channels to inspect the saved association
          before another change. (BOT_WORKFLOWS_OUTCOME_UNKNOWN)
        </Text>
      )}
      {!!feedback && (
        <Text accessibilityRole="alert" style={styles.muted}>
          {feedback}
        </Text>
      )}
      <Text style={styles.muted}>
        Text-only sharing uses Amble&apos;s Claude chat profile. Optional channel tools require a
        separate review. Changing or pausing an association stops its active turn; older threads
        remain blocked.
      </Text>
    </View>
  );
}

function SlackAssociationDetails({ state }: { state: SlackAssociationState }) {
  const {
    loaded,
    size,
    choice,
    selectedDisplay,
    options,
    setChoice,
    dot,
    binding,
    selectedRecovery,
    busy,
    uncertain,
    share,
    pause,
    recover,
  } = state;
  const recoverSelected = useCallback(() => {
    if (selectedRecovery)
      recover(selectedRecovery.connectionId, selectedRecovery.channelId, selectedRecovery.revision);
  }, [selectedRecovery, recover]);
  const pauseSelected = useCallback(() => {
    if (binding) pause(binding);
  }, [binding, pause]);
  const retireSelected = useCallback(() => {
    if (binding) recover(binding.connectionId, binding.channelId, binding.revision, true);
  }, [binding, recover]);
  if (!loaded) return null;
  return (
    <>
      <SelectField
        size={size}
        label="Slack channel"
        value={choice}
        selectedDisplay={selectedDisplay}
        options={options}
        onChange={setChoice}
        placeholder="Choose an approved channel"
        emptyText="Approve a Claude general-chat channel in Amble in Slack below."
      />
      {dot && (
        <View style={styles.section}>
          <Text selectable style={styles.text}>
            {dot.name}
          </Text>
          <Text selectable style={styles.muted}>
            {dot.instructions || "No additional instructions."}
          </Text>
        </View>
      )}
      {binding && (
        <Text style={styles.muted}>
          {bindingStatus(uncertain, !!selectedRecovery, binding.enabled)} ·{" "}
          {binding.specialist.name} · revision {binding.revision}
        </Text>
      )}
      {selectedRecovery && (
        <SlackSelectedRecovery
          recovery={selectedRecovery}
          size={size}
          busy={busy}
          uncertain={uncertain}
          onRecover={recoverSelected}
        />
      )}
      {loaded.capacity && (
        <Text style={styles.muted}>
          {loaded.capacity.used} conversation associations · {loaded.capacity.reserved} reserved
          outcomes · limit {loaded.capacity.limit}
        </Text>
      )}
      <Button size={size} variant="outline" disabled={shareUnavailable(state)} onPress={share}>
        Share specialist with this channel
      </Button>
      {dot && state.selected && (
        <BotsSlackToolsReview
          serverId={state.serverId}
          connectionId={state.selected.connectionId}
          channelId={state.selected.channelId}
          data={state.data}
          dot={dot}
          disabled={busy || uncertain || !!selectedRecovery || !state.enabled}
          onSaved={state.toolSaved}
        />
      )}
      {binding && (
        <View style={styles.row}>
          {binding.enabled && !selectedRecovery && (
            <Button
              size={size}
              variant="outline"
              disabled={busy || uncertain}
              onPress={pauseSelected}
            >
              Pause specialist in this channel
            </Button>
          )}
          <Button
            size={size}
            variant="outline"
            disabled={busy || uncertain}
            onPress={retireSelected}
          >
            Pause and retire old thread associations
          </Button>
        </View>
      )}
      {binding?.enabled && !selectedRecovery && (
        <SlackChannelBots state={state} binding={binding} />
      )}
      <SlackAssociations state={state} />
    </>
  );
}

function SlackSelectedRecovery({
  recovery,
  size,
  busy,
  uncertain,
  onRecover,
}: {
  recovery: NonNullable<BotWorkflowsResult["recovery"]>[number];
  size: "sm" | "md";
  busy: boolean;
  uncertain: boolean;
  onRecover: () => void;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.error}>
        {recovery.reason === "uncertain_change"
          ? "Execution stays blocked until you explicitly save a paused state. Refreshing does not restore the old grant."
          : "A previous creation is uncertain and still reserves capacity. Inspect its original Slack receipt before retiring associations."}
      </Text>
      {recovery.reason === "uncertain_change" && (
        <Button size={size} variant="outline" disabled={busy || uncertain} onPress={onRecover}>
          Save paused state
        </Button>
      )}
    </View>
  );
}

/** More Bots for the chosen channel; the associated Bot stays its default. */
function SlackChannelBots({
  state,
  binding,
}: {
  state: SlackAssociationState;
  binding: BotSlackBinding;
}) {
  const { data, serverId, busy, uncertain, enabled } = state;
  const choices = useMemo(
    () =>
      roomChoices(
        data.dots.filter((entry) => effectiveBotsPolicy(data, entry).connectedApps),
        binding.specialist.name,
      ),
    [data, binding.specialist.name],
  );
  return (
    <View style={styles.section}>
      <Text style={styles.title}>Other Bots in this channel</Text>
      <Text style={styles.muted}>
        {binding.specialist.name} answers when no Bot is named. Write @Name to hand off to another
        Bot; in a direct message that Bot keeps answering until you name another. A channel with
        reviewed tools keeps only {binding.specialist.name}.
      </Text>
      <ChannelRoomEditor
        serverId={serverId}
        surface="slack"
        connectionId={binding.connectionId}
        channelId={binding.channelId}
        choices={choices}
        disabled={busy || uncertain || !enabled}
      />
    </View>
  );
}

function SlackAssociations({ state }: { state: SlackAssociationState }) {
  const { loaded, binding, selectedRecovery } = state;
  if (!loaded) return null;
  return (
    <>
      {loaded.bindings
        .filter(
          (entry) =>
            entry.connectionId !== binding?.connectionId || entry.channelId !== binding?.channelId,
        )
        .map((entry) => (
          <SlackBindingRow
            key={`${entry.connectionId}:${entry.channelId}`}
            entry={entry}
            state={state}
          />
        ))}
      {loaded.recovery
        ?.filter(
          (entry) =>
            !loaded.bindings.some(
              (row) => row.connectionId === entry.connectionId && row.channelId === entry.channelId,
            ) &&
            (entry.connectionId !== selectedRecovery?.connectionId ||
              entry.channelId !== selectedRecovery?.channelId),
        )
        .map((entry) => (
          <SlackRecoveryRow
            key={`recovery:${entry.connectionId}:${entry.channelId}`}
            entry={entry}
            state={state}
          />
        ))}
    </>
  );
}

function SlackBindingRow({
  entry,
  state,
}: {
  entry: BotSlackBinding;
  state: SlackAssociationState;
}) {
  const { loaded, busy, uncertain, pause, recover, size } = state;
  const recovery = loaded?.recovery?.find(
    (row) => row.connectionId === entry.connectionId && row.channelId === entry.channelId,
  );
  const pauseEntry = useCallback(() => pause(entry), [pause, entry]);
  const retireEntry = useCallback(
    () => recover(entry.connectionId, entry.channelId, entry.revision, true),
    [recover, entry],
  );
  const recoverEntry = useCallback(
    () => recover(entry.connectionId, entry.channelId, entry.revision),
    [recover, entry],
  );
  return (
    <View key={`${entry.connectionId}:${entry.channelId}`} style={styles.row}>
      <Text style={styles.muted}>
        {entry.connectionId} / {entry.channelId} · {entry.specialist.name} ·{" "}
        {bindingStatus(uncertain, !!recovery, entry.enabled)}
      </Text>
      {entry.enabled && (
        <Button
          size={size}
          variant="outline"
          disabled={busy || uncertain || recovery?.reason === "uncertain_change"}
          onPress={pauseEntry}
        >
          Pause specialist in this channel
        </Button>
      )}
      <Button size={size} variant="outline" disabled={busy || uncertain} onPress={retireEntry}>
        Pause and retire old thread associations
      </Button>
      {recovery?.reason === "uncertain_change" && (
        <Button size={size} variant="outline" disabled={busy || uncertain} onPress={recoverEntry}>
          Save paused state
        </Button>
      )}
    </View>
  );
}

function SlackRecoveryRow({
  entry,
  state,
}: {
  entry: NonNullable<BotWorkflowsResult["recovery"]>[number];
  state: SlackAssociationState;
}) {
  const { busy, uncertain, recover, size } = state;
  const recoverEntry = useCallback(
    () => recover(entry.connectionId, entry.channelId, entry.revision),
    [recover, entry],
  );
  return (
    <View key={`recovery:${entry.connectionId}:${entry.channelId}`} style={styles.row}>
      <Text style={styles.error}>
        {entry.connectionId} / {entry.channelId} · Recovery required. Execution remains blocked.
      </Text>
      <Button size={size} variant="outline" disabled={busy || uncertain} onPress={recoverEntry}>
        Save paused state
      </Button>
    </View>
  );
}

function shareUnavailable(state: SlackAssociationState): boolean {
  return (
    state.busy ||
    !state.selected ||
    !state.enabled ||
    state.uncertain ||
    !!state.selectedRecovery ||
    !state.dot?.name.trim()
  );
}
