import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { resolveSelectedModelLabel } from "@/provider-selection/provider-selection";
import {
  BotPanel,
  type BotPanelActivityKind,
  type BotPanelDisclosureState,
  type BotPanelProps,
  type BotPanelSettingsGroup,
  type BotSwitchState,
} from "../bot-panel";
import { DotMascot } from "../mascot";
import type { Dot, DotChat, DotsData } from "../model";
import {
  useProviderContinue,
  type ContinueTarget,
} from "@/features/providers/provider-continuation";
import {
  backupContext,
  backupEntries,
  backupScopeIds,
  buildBackups,
  buildProviderCatalog,
  earlierChats,
  modelStatus,
  panelCapabilities,
  panelRows,
  scopedBackupRows,
  type Translate,
} from "./data";
import { LYRE_ROUTING_BACKUPS_LABEL } from "@getpaseo/protocol/amble-routing";
import type { BotPanelSources } from "./use-bot-panel-sources";

/**
 * The last disclosure state, kept for the session so the panel opens as the person left it after
 * switching bots or chats (each chat mounts its own panel). It is view state only.
 */
let rememberedDisclosure: Partial<BotPanelDisclosureState> | undefined;

function rememberDisclosure(state: BotPanelDisclosureState) {
  rememberedDisclosure = state;
}

export function resetBotPanelDisclosureForTests() {
  rememberedDisclosure = undefined;
}

export interface BotPanelActions {
  /** Opens the existing Specialist settings, on a group when one is named. */
  openSettings(group: BotPanelSettingsGroup): void;
  /** Opens the existing owner of that kind of activity. */
  openActivity(kind: BotPanelActivityKind): void;
  /** Opens the existing Connections panel, where a provider is added. */
  openConnections?(): void;
  openLearning?(): void;
  openChat(chat: DotChat): void;
  deleteChat?(chat: DotChat): void;
  archiveChat?(chat: DotChat): Promise<boolean>;
}

export interface BotPanelContainerProps {
  sources: BotPanelSources;
  dot: Dot;
  data: DotsData;
  /** The chat on screen. Its saved row decides which chats are "earlier". */
  chat: DotChat | null;
  compact: boolean;
  onClose?: () => void;
  /** Defaults to the bot's mascot. */
  avatar?: ReactNode;
  hostLabel(serverId: string): string;
  actions: BotPanelActions;
  /** Titles from the host sync, preferred over the saved title when present. */
  titleFor?(chat: DotChat): string;
  now?: number;
}

const DISCONNECTED_CLIENT = {
  continueAgentOnProvider: () =>
    Promise.reject(
      Object.assign(new Error("DAEMON_CONNECTION_LOST"), { code: "DAEMON_CONNECTION_LOST" }),
    ),
  setAgentModel: () => Promise.reject(new Error("DAEMON_CONNECTION_LOST")),
};

function useTranslate(): Translate {
  const { t } = useTranslation();
  return t as unknown as Translate;
}

type PickTarget = Parameters<NonNullable<BotPanelProps["onSelectModel"]>>[0];

/** The current provider, key and model as the chat reports them, and what it can move to. */
function usePanelModel(sources: BotPanelSources) {
  const t = useTranslate();
  const { agent, providers: selectorProviders, providersLoading } = sources;
  const catalog = useMemo(
    () =>
      buildProviderCatalog(
        selectorProviders,
        { connectionSwitching: sources.connectionSwitching },
        t,
      ),
    [selectorProviders, sources.connectionSwitching, t],
  );
  const model = useMemo<BotPanelProps["model"]>(() => {
    if (!agent) {
      return {
        providerId: "",
        keyId: "",
        modelId: "",
        providerLabel: t("Not connected"),
        modelLabel: t("Unknown model"),
        status: "unavailable",
      };
    }
    const owner = catalog.providerOfKey.get(agent.provider);
    const group = catalog.providers.find((entry) => entry.id === owner?.id);
    const key = group?.keys.find((entry) => entry.id === agent.provider);
    return {
      providerId: owner?.id ?? agent.provider,
      keyId: agent.provider,
      modelId: agent.model ?? "",
      providerLabel: owner?.label ?? agent.provider,
      // The connection name only helps when there is more than one to tell apart.
      ...(group && group.keys.length > 1 && key ? { keyLabel: key.label } : {}),
      modelLabel: resolveSelectedModelLabel({
        providers: selectorProviders,
        selectedProvider: agent.provider,
        selectedModel: agent.model ?? "",
        isLoading: providersLoading,
      }),
      status: modelStatus({ status: agent.status, pendingPermissions: agent.pendingPermissions }),
    };
  }, [agent, catalog, selectorProviders, providersLoading, t]);
  return { catalog, model };
}

/**
 * The single model selector. A pick on the chat's own key is the ordinary model change the
 * composer's picker makes. A pick on any other key or provider moves the same chat there,
 * asking once per provider on this device before the history is sent.
 */
function usePanelSwitch(input: { sources: BotPanelSources; chat: DotChat | null }) {
  const { sources, chat } = input;
  const t = useTranslate();
  const { agent, client } = sources;
  const busy = agent ? agent.status === "running" || agent.pendingPermissions > 0 : false;
  const continuer = useProviderContinue({
    client: client ?? DISCONNECTED_CLIENT,
    agentId: agent?.id ?? chat?.agentId ?? "",
    capabilitySupported: sources.continueSupported,
    current: { provider: agent?.provider ?? "", model: agent?.model ?? null },
    busy,
  });
  const { request, clearError } = continuer;
  const [modelChange, setModelChange] = useState<{
    state: "idle" | "pending" | "error";
    message?: string;
  }>({ state: "idle" });

  const continueOn = useCallback(
    (keyId: string, modelId: string) => {
      clearError();
      setModelChange({ state: "idle" });
      const target: ContinueTarget = modelId
        ? { provider: keyId, model: modelId }
        : { provider: keyId };
      void request(target);
    },
    [clearError, request],
  );
  const agentId = agent?.id;
  const currentKey = agent?.provider;
  const onSelectModel = useCallback(
    (pick: PickTarget) => {
      if (pick.keyId !== currentKey) {
        continueOn(pick.keyId, pick.modelId);
        return;
      }
      if (!client || !agentId) return;
      clearError();
      setModelChange({ state: "pending" });
      client
        .setAgentModel(agentId, pick.modelId || null)
        .then(() => setModelChange({ state: "idle" }))
        .catch((error: unknown) => {
          const detail = error instanceof Error && error.message ? `: ${error.message}` : "";
          setModelChange({
            state: "error",
            message: `${t(
              "Could not change the model. The chat keeps its current model.",
            )} (PROVIDER_MODEL_CHANGE_FAILED${detail})`,
          });
        });
    },
    [client, agentId, currentKey, continueOn, clearError, t],
  );

  let switchState: BotSwitchState = continuer.state;
  let errorMessage = continuer.errorMessage ?? undefined;
  if (modelChange.state === "pending") switchState = "pending";
  else if (modelChange.state === "error" && switchState === "idle") {
    switchState = "error";
    errorMessage = modelChange.message;
  }
  if (!agent && switchState !== "unsupported") {
    switchState = "error";
    errorMessage = t("This chat's computer is not connected, so its provider cannot change now.");
  }
  return {
    switchState,
    errorMessage,
    onSelectModel,
  };
}

/** Backups, settings rows, capabilities and the earlier-conversation list. */
export function usePanelSections(props: BotPanelContainerProps) {
  const t = useTranslate();
  const { sources, dot, data, chat, actions, hostLabel, titleFor } = props;
  const { routing, agent } = sources;
  const labels = agent?.labels;
  const agentId = agent?.id;
  const canEditScope = Boolean(agentId && sources.client?.updateAgent);
  const scopeIds = useMemo(() => backupScopeIds(labels), [labels]);
  const saveScope = useCallback(
    (ids: string[] | null) => {
      if (!sources.client?.updateAgent || !agentId) return;
      void sources.client
        .updateAgent(agentId, {
          labels: { [LYRE_ROUTING_BACKUPS_LABEL]: ids ? JSON.stringify(ids) : "" },
        })
        .catch(() => undefined);
    },
    [sources.client, agentId],
  );
  const toggleScope = useCallback(() => {
    if (scopeIds.length > 0) {
      saveScope(null);
      return;
    }
    const ids = routing.rows.filter((row) => row.enabled !== false).map((row) => row.entry.id);
    if (ids.length > 0) saveScope(ids);
  }, [routing.rows, saveScope, scopeIds]);
  const backups = useMemo(() => {
    const context = backupContext(labels);
    return buildBackups({
      hostSupportsRouting: routing.hostSupported,
      routingOptIn: routing.optIn,
      context,
      load: routing.load,
      entries: backupEntries(scopedBackupRows(routing.rows, labels), context, t),
      saveError: routing.saveError,
      ownScope: scopeIds.length > 0,
      onToggleScope: canEditScope ? toggleScope : undefined,
      t,
    });
  }, [routing, labels, t, scopeIds, canEditScope, toggleScope]);
  const moveBackup = useCallback(
    (id: string, direction: "up" | "down") => {
      if (scopeIds.length === 0) {
        routing.move(id, direction === "up" ? -1 : 1);
        return;
      }
      const next = [...scopeIds];
      const index = next.indexOf(id);
      const target = index + (direction === "up" ? -1 : 1);
      if (index < 0 || target < 0 || target >= next.length) return;
      const current = next[index];
      const other = next[target];
      if (!current || !other) return;
      next[index] = other;
      next[target] = current;
      saveScope(next);
    },
    [routing, scopeIds, saveScope],
  );
  const toggleBackup = useCallback(
    (id: string, enabled: boolean) => {
      if (scopeIds.length === 0) {
        routing.setEnabled(id, enabled);
        return;
      }
      saveScope(enabled ? [...scopeIds, id] : scopeIds.filter((value) => value !== id));
    },
    [routing, scopeIds, saveScope],
  );
  const { taskSources, policy, chats } = data;
  const rows = useMemo(
    () => panelRows({ dot, data: { taskSources }, hostLabel, t }),
    [dot, taskSources, hostLabel, t],
  );
  const capabilities = useMemo(() => panelCapabilities(dot, { policy }, t), [dot, policy, t]);
  const earlier = useMemo(
    () => earlierChats(chats, dot.id, chat?.draftId ?? null, titleFor),
    [chats, dot.id, chat?.draftId, titleFor],
  );
  const { openChat, deleteChat } = actions;
  const openEarlier = useCallback(
    (id: string) => {
      const target = chats.find((entry) => entry.draftId === id && entry.dotId === dot.id);
      if (target) openChat(target);
    },
    [chats, dot.id, openChat],
  );
  const deleteEarlier = useMemo(
    () =>
      deleteChat
        ? (id: string) => {
            const target = chats.find((entry) => entry.draftId === id && entry.dotId === dot.id);
            if (target) deleteChat(target);
          }
        : undefined,
    [chats, dot.id, deleteChat],
  );
  // Activity counts need requests the footer owners make when their panel opens. Only running
  // work is known here; the rest read "-" until a count source exists, and the rows still open
  // the owners.
  const running = agent === null ? null : Number(agent.status === "running");
  const activity = useMemo<BotPanelProps["activity"]>(
    () => ({
      running,
      schedules: null,
      responsibilities: null,
      memories: null,
    }),
    [running],
  );
  return {
    backups,
    moveBackup,
    toggleBackup,
    rows,
    capabilities,
    earlier,
    openEarlier,
    deleteEarlier,
    activity,
  };
}

/**
 * Turns the existing owners' data into Bot panel props and runs the model selector with the
 * no confirmation. It decides nothing itself: the host refuses what it refuses,
 * every other control opens the owner that already exists.
 */
export function BotPanelContainer(props: BotPanelContainerProps) {
  const { sources, dot, chat, compact, actions } = props;
  const t = useTranslate();
  const { catalog, model } = usePanelModel(sources);
  const selector = usePanelSwitch({ sources, chat });
  const sections = usePanelSections(props);
  const modelPicker = useMemo<BotPanelProps["modelPicker"]>(
    () => ({
      providers: sources.providers,
      serverId: sources.serverId ?? null,
      isLoading: sources.providersLoading,
      onOpen: sources.refreshProviders,
    }),
    [sources.providers, sources.serverId, sources.providersLoading, sources.refreshProviders],
  );
  const avatar = useMemo(
    () => props.avatar ?? <DotMascot identity={dot.id} small />,
    [props.avatar, dot.id],
  );
  const bot = useMemo(() => ({ id: dot.id, name: dot.name, avatar }), [dot.id, dot.name, avatar]);
  // Clear context needs a user-triggered same-chat renewal request. The host only renews a chat
  // by itself (context-usage threshold or an accepted suggestion), so the control stays visible
  // and disabled with its reason. The handler is never reachable while the reason is set.
  const clearContext = useCallback(() => undefined, []);
  return (
    <BotPanel
      bot={bot}
      compact={compact}
      onClose={props.onClose}
      model={model}
      providers={catalog.providers}
      modelPicker={modelPicker}
      switchState={selector.switchState}
      errorMessage={selector.errorMessage}
      onSelectModel={selector.onSelectModel}
      onConnectProvider={actions.openConnections}
      backups={sections.backups}
      onToggleBackupEntry={sections.toggleBackup}
      onMoveBackupEntry={sections.moveBackup}
      rows={sections.rows}
      capabilities={sections.capabilities}
      activity={sections.activity}
      onOpenSettings={actions.openSettings}
      onOpenActivity={actions.openActivity}
      onOpenLearning={actions.openLearning}
      onOpenApps={actions.openConnections}
      onClearContext={clearContext}
      clearContextUnavailableReason={t("Needs a host update")}
      earlierChats={sections.earlier}
      onOpenEarlierChat={sections.openEarlier}
      onDeleteEarlierChat={sections.deleteEarlier}
      defaultDisclosure={rememberedDisclosure}
      onDisclosureChange={rememberDisclosure}
      now={props.now}
    />
  );
}
