import { directKeySource } from "@getpaseo/protocol/direct-key-sources";
import {
  LYRE_ROUTING_PROVIDER_ID,
  LYRE_ROUTING_BACKUPS_LABEL,
  parseRoutingBackupIds,
} from "@getpaseo/protocol/amble-routing";
import { nativeAccountGroupLabel } from "@getpaseo/protocol/native-cli-accounts";
import { providerSwitchingSource } from "@getpaseo/protocol/provider-switching";
import type { AgentLifecycleStatus } from "@getpaseo/protocol/agent-lifecycle";
import type {
  BotBackupEntry,
  BotBackupEntryState,
  BotModelStatus,
  BotPanelBackups,
  BotPanelCapability,
  BotPanelEarlierChat,
  BotPanelProps,
  BotPanelRow,
} from "../bot-panel";
import type { Dot, DotChat, DotsData } from "../model";
import { effectiveBotsPolicy } from "../model";
import type { ProviderSelectorProvider } from "@/provider-selection/provider-selection";
import type { RoutingRowModel } from "@/features/routing/amble-routing";

/**
 * Pure builders that turn existing owners' data into Bot panel props. Nothing here fetches,
 * decides authority or changes state, so the panel can only show what those owners already say.
 */

export type Translate = (key: string, values?: Record<string, unknown>) => string;

export interface BotChatAgentInfo {
  archivedAt?: Date | null;
  projectPlacement?: {
    projectName?: string | null;
    workspaceName?: string | null;
    checkout?: { isGit?: boolean; currentBranch?: string | null } | null;
  } | null;
}

export interface BotChatRow {
  id: string;
  title: string;
  createdAt: number;
  current: boolean;
  archived: boolean;
  branch: string | null;
  workspaceLabel: string | null;
  hostLabel: string | null;
}

function botChatBranch(agent: BotChatAgentInfo | undefined): string | null {
  const checkout = agent?.projectPlacement?.checkout;
  if (!checkout || checkout.isGit !== true) return null;
  return checkout.currentBranch?.trim() || null;
}

function botChatWorkspace(agent: BotChatAgentInfo | undefined): string | null {
  return (
    agent?.projectPlacement?.workspaceName?.trim() ||
    agent?.projectPlacement?.projectName?.trim() ||
    null
  );
}

/**
 * Every saved chat of the bot, including the one on screen, with the host facts the settings list
 * shows. A host-archived agent is archived here; a local archive set by the Bots action also counts.
 */
export function botChatRows(input: {
  chats: readonly DotChat[];
  dotId: string;
  currentDraftId: string | null;
  titleFor?: (chat: DotChat) => string;
  agentFor?: (serverId: string, agentId: string) => BotChatAgentInfo | undefined;
  hostLabel?: (serverId: string) => string;
}): BotChatRow[] {
  const titleFor = input.titleFor ?? ((chat: DotChat) => chat.title);
  return input.chats
    .filter((chat) => chat.dotId === input.dotId)
    .map((chat) => {
      const agent =
        chat.serverId && chat.agentId ? input.agentFor?.(chat.serverId, chat.agentId) : undefined;
      return {
        id: chat.draftId,
        title: titleFor(chat).trim(),
        createdAt: chat.createdAt,
        current: chat.draftId === input.currentDraftId,
        archived: Boolean(chat.archivedAt) || agent?.archivedAt != null,
        branch: botChatBranch(agent),
        workspaceLabel: botChatWorkspace(agent),
        hostLabel: chat.serverId ? (input.hostLabel?.(chat.serverId) ?? null) : null,
      };
    })
    .sort(
      (left, right) =>
        Number(right.current) - Number(left.current) ||
        right.createdAt - left.createdAt ||
        left.id.localeCompare(right.id),
    );
}

/** The host-written display labels a chat carries (never a source of authority). */
export const AUTOMATIC_FAILOVER_LABEL = "lyre.keys.autoFailover";
export const ROUTING_ENTRY_LABEL = "lyre.routing.entry";
export const ROUTING_ENABLED_LABEL = "lyre.routing.enabled";

export function modelStatus(input: {
  status: AgentLifecycleStatus | undefined;
  pendingPermissions: number;
}): BotModelStatus {
  if (!input.status) return "unavailable";
  if (input.pendingPermissions > 0 || input.status === "error") return "attention";
  if (input.status === "running" || input.status === "initializing") return "working";
  if (input.status === "closed") return "unavailable";
  return "ready";
}

export type PanelProviderGroup = BotPanelProps["providers"][number];
export type PanelKey = PanelProviderGroup["keys"][number];

/** The providers and keys a chat can move to, plus how a key maps back to its provider. */
export interface ProviderCatalog {
  providers: PanelProviderGroup[];
  /** Provider (service) id of each key's host provider id. Consent is kept per provider. */
  providerOfKey: ReadonlyMap<string, { id: string; label: string }>;
}

function sourceGroupLabel(source: string): string {
  if (source.startsWith("cli:") || source.startsWith("connections:"))
    return nativeAccountGroupLabel(source).replace(/ accounts$/, "");
  return directKeySource(source)?.label ?? source;
}

interface Connection {
  id: string;
  label: string;
  /** The service several keys share (a sign-in or API-key source), when the host reports one. */
  source: string | undefined;
  kind: PanelKey["kind"];
  models: { id: string; label: string }[];
  unavailable?: string;
}

function connectionsOf(provider: ProviderSelectorProvider, t: Translate): Connection[] {
  const selection = provider.modelSelection;
  let kind: PanelKey["kind"] = "built-in";
  if (provider.cliAccountSource) kind = "account";
  else if (provider.directKeySource) kind = "api-key";
  const source = providerSwitchingSource(provider);
  if (selection.kind !== "models") {
    return [
      {
        id: provider.id,
        label: provider.label,
        source,
        kind,
        models: [],
        unavailable:
          selection.kind === "loading"
            ? t("This provider is still loading its models.")
            : selection.message,
      },
    ];
  }
  // Grouped local models list rows of several providers; each row names its own provider.
  const byProvider = new Map<string, Connection>();
  for (const row of selection.rows) {
    let entry = byProvider.get(row.provider);
    if (!entry) {
      const own = row.provider === provider.id;
      entry = {
        id: row.provider,
        label: own ? provider.label : row.providerLabel,
        source: own ? source : undefined,
        kind: own ? kind : "built-in",
        models: [],
      };
      byProvider.set(row.provider, entry);
    }
    entry.models.push({ id: row.modelId, label: row.modelLabel });
  }
  return [...byProvider.values()];
}

/**
 * Providers, then each provider's keys, then models, from the same host list and grouping rule
 * the app's model selector uses: keys of one sign-in or API-key source are one provider, and
 * everything else stands alone. Without `providerConnectionSwitching` the host has no keys to
 * choose between, so every provider has exactly one. Amble Routing is not a target. Labels
 * are provider and connection names; no key material is ever read here.
 */
export function buildProviderCatalog(
  selectorProviders: readonly ProviderSelectorProvider[],
  options: {
    connectionSwitching: boolean;
  },
  t: Translate,
): ProviderCatalog {
  const groups = new Map<string, { label: string; connections: Connection[] }>();
  for (const provider of selectorProviders) {
    if (provider.id === LYRE_ROUTING_PROVIDER_ID) continue;
    for (const connection of connectionsOf(provider, t)) {
      if (connection.id === LYRE_ROUTING_PROVIDER_ID) continue;
      const grouped = options.connectionSwitching && connection.source;
      const id = grouped ? connection.source! : connection.id;
      let group = groups.get(id);
      if (!group) {
        group = {
          label: grouped ? sourceGroupLabel(connection.source!) : connection.label,
          connections: [],
        };
        groups.set(id, group);
      }
      if (!group.connections.some((entry) => entry.id === connection.id))
        group.connections.push(connection);
    }
  }
  const providerOfKey = new Map<string, { id: string; label: string }>();
  for (const [id, group] of groups)
    for (const connection of group.connections)
      providerOfKey.set(connection.id, { id, label: group.label });
  const providers = [...groups].map(([id, group]): PanelProviderGroup => {
    const keys = group.connections.map(
      (connection): PanelKey => ({
        id: connection.id,
        label: connection.label,
        kind: connection.kind,
        available: connection.unavailable === undefined,
        ...(connection.unavailable ? { unavailableReason: connection.unavailable } : {}),
        models: connection.models,
      }),
    );
    const open = keys.find((key) => key.available);
    return Object.assign(
      { id, label: group.label, available: open !== undefined },
      open ? {} : { unavailableReason: keys[0]?.unavailableReason },
      { keys },
    );
  });
  return { providers, providerOfKey };
}

export type BackupContext =
  | { kind: "automatic" }
  | { kind: "routing"; entryId: string | null }
  | { kind: "none" };

export function backupContext(labels: Readonly<Record<string, string>> | undefined): BackupContext {
  if (labels?.[AUTOMATIC_FAILOVER_LABEL] === "true") return { kind: "automatic" };
  if (labels?.[ROUTING_ENABLED_LABEL] === "true")
    return { kind: "routing", entryId: labels[ROUTING_ENTRY_LABEL] ?? null };
  return { kind: "none" };
}

/** The Bot's own ordered backup ids, or [] when it uses the host list. */
export function backupScopeIds(labels: Readonly<Record<string, string>> | undefined): string[] {
  return parseRoutingBackupIds(labels?.[LYRE_ROUTING_BACKUPS_LABEL]);
}

/** Rows in the Bot's own order; the host list when the Bot has no own list. */
export function scopedBackupRows(
  rows: readonly RoutingRowModel[],
  labels: Readonly<Record<string, string>> | undefined,
): RoutingRowModel[] {
  const ids = backupScopeIds(labels);
  if (ids.length === 0) return [...rows];
  const byId = new Map(rows.map((row) => [row.entry.id, row]));
  const scoped: RoutingRowModel[] = [];
  for (const id of ids) {
    const row = byId.get(id);
    if (row) scoped.push(row);
  }
  return scoped;
}

function entryState(row: RoutingRowModel, context: BackupContext): BotBackupEntryState {
  const status = row.status;
  if (status.kind === "cooling_down") return "cooldown";
  if (status.kind === "needs_attention") return "failed";
  if (status.kind === "off") return "standby";
  // The host's "active" is the next runnable entry for a new request. It is only the chat's own
  // entry when this chat is routed and the host names that entry on the chat.
  if (context.kind === "routing" && context.entryId === row.entry.id) return "active";
  return "standby";
}

export function backupEntries(
  rows: readonly RoutingRowModel[],
  context: BackupContext,
  t: Translate,
): BotBackupEntry[] {
  return rows.map((row) => {
    const notes = [
      ...(row.manualOnly ? [t("Manual only")] : []),
      ...(row.policyNote ? [row.policyNote] : []),
      ...row.warnings,
    ];
    return {
      id: row.entry.id,
      label: row.entry.label?.trim() || row.modelLabel || row.entry.providerId,
      providerLabel: row.connectionLabel ?? t("Connection missing"),
      enabled: row.enabled,
      state: entryState(row, context),
      ...(notes.length ? { note: notes.join(" ") } : {}),
    };
  });
}

export type RoutingLoad = "off" | "loading" | "loaded" | "error";

/** Why the Routing list is shown read-only, or that edits apply to every chat. */
function routingReason(
  input: { saveError?: string; load: RoutingLoad; ownScope?: boolean },
  t: Translate,
): string {
  if (input.saveError !== undefined) return input.saveError;
  if (input.load === "error") return t("Could not read the Routing list from this computer.");
  if (input.ownScope)
    return t("This Bot uses its own backup order. Changes here update this Bot only.");
  return t("Changes here edit the Routing list shared by every chat on this computer.");
}

export function buildBackups(input: {
  hostSupportsRouting: boolean;
  routingOptIn: boolean;
  context: BackupContext;
  load: RoutingLoad;
  entries: BotBackupEntry[];
  saveError?: string;
  /** True when the Bot holds its own ordered subset instead of the host list. */
  ownScope?: boolean;
  onToggleScope?: () => void;
  t: Translate;
}): BotPanelBackups {
  const { t, context } = input;
  const base = {
    entries: input.entries,
    canEnableRouting: false,
    ...(input.ownScope ? { scope: "bot" as const } : { scope: "host" as const }),
    ...(input.onToggleScope ? { onToggleScope: input.onToggleScope } : {}),
  } as const;
  if (context.kind === "automatic") {
    return {
      ...base,
      mode: "automatic",
      reason: t(
        "Automatic switching and Amble Routing are mutually exclusive for a chat. This chat uses Automatic, so the saved Routing order is shown for reference.",
      ),
    };
  }
  if (context.kind === "routing") {
    const reason = routingReason(input, t);
    return { ...base, mode: "routing", reason };
  }
  if (!input.hostSupportsRouting) {
    return {
      ...base,
      entries: [],
      mode: "unavailable",
      reason: t("Needs a host update. This computer does not offer Amble Routing yet."),
    };
  }
  if (!input.routingOptIn) {
    return {
      ...base,
      entries: [],
      mode: "unavailable",
      reason: t("Amble Routing is turned off in Experiments settings."),
    };
  }
  return {
    ...base,
    mode: "off",
    reason: t(
      "Backups run through Amble Routing, which a chat chooses when it starts. An existing chat cannot opt in yet.",
    ),
  };
}

export function panelRows(input: {
  dot: Dot;
  data: Pick<DotsData, "taskSources">;
  hostLabel: (serverId: string) => string;
  t: Translate;
}): BotPanelRow[] {
  const { dot, data, t } = input;
  const none = t("None");
  const binding = dot.modelBinding;
  const computer = dot.computerBinding;
  const source = data.taskSources?.[dot.id]?.trim();
  const spaces = dot.authorizedSpaceIds?.length ?? 0;
  return [
    {
      id: "model",
      group: "models",
      label: t("Starting model"),
      value: binding
        ? `${binding.provider}${binding.model ? ` / ${binding.model}` : ""}`
        : t("Host default"),
    },
    {
      id: "computer",
      group: "computer",
      label: t("Computer"),
      value: computer ? input.hostLabel(computer.serverId) : none,
    },
    { id: "source", group: "computer", label: t("Source"), value: source || none },
    {
      id: "spaces",
      group: "spaces",
      label: t("Spaces"),
      value: spaces ? t("{{count}} allowed", { count: spaces }) : none,
    },
  ];
}

export function panelCapabilities(
  dot: Dot,
  data: Pick<DotsData, "policy">,
  t: Translate,
): BotPanelCapability[] {
  const policy = effectiveBotsPolicy(data, dot);
  const word = (on: boolean) => (on ? t("Allowed") : t("Off"));
  const source = dot.computerBinding?.source;
  const browser = source?.kind === "device-browser" || source?.kind === "host-browser";
  return [
    { id: "research", label: t("Research"), value: word(policy.research) },
    { id: "memory", label: t("Memory"), value: word(policy.memory) },
    { id: "connections", label: t("Connections"), value: word(policy.connectedApps) },
    { id: "browser", label: t("Browser"), value: browser ? t("Linked") : t("Off") },
  ];
}

/**
 * Every saved chat of the bot except the one on screen, as the panel lists them. Nothing is
 * dropped: this is the whole of the bot's saved chats, and the panel sorts them newest first.
 */
export function earlierChats(
  chats: readonly DotChat[],
  dotId: string,
  currentDraftId: string | null,
  titleFor: (chat: DotChat) => string = (chat) => chat.title,
): BotPanelEarlierChat[] {
  return chats
    .filter((chat) => chat.dotId === dotId && chat.draftId !== currentDraftId)
    .map((chat) => ({ id: chat.draftId, title: titleFor(chat), updatedAt: chat.createdAt }));
}

/**
 * The chat selecting a bot opens: the one already on screen for it, else its newest saved chat
 * (latest creation time, the later saved row on a tie). No chat means the landing composer;
 * selecting a bot never creates a second chat.
 */
export function chatToOpen(
  chats: readonly DotChat[],
  dotId: string,
  retainedDraftId: string | null | undefined,
): DotChat | undefined {
  let newest: DotChat | undefined;
  for (const entry of chats) {
    if (entry.dotId !== dotId) continue;
    if (retainedDraftId) {
      if (entry.draftId === retainedDraftId) return entry;
      continue;
    }
    if (entry.archivedAt) continue;
    if (!newest || entry.createdAt >= newest.createdAt) newest = entry;
  }
  return newest;
}

/** The bot's current chat: the open one when it belongs to the bot, else the one a select opens. */
export function currentChat(
  chats: readonly DotChat[],
  dotId: string,
  openDraftId: string | null | undefined,
): DotChat | null {
  const open = openDraftId
    ? chats.find((chat) => chat.dotId === dotId && chat.draftId === openDraftId)
    : undefined;
  return open ?? chatToOpen(chats, dotId, null) ?? null;
}

/**
 * The chat the Bot's task list is read from: the open one when it runs on a computer, else the
 * newest that does, archived ones last. Null when the Bot has no task to list.
 */
export function taskListChat(
  chats: readonly DotChat[],
  dotId: string,
  openDraftId: string | null | undefined,
): DotChat | null {
  const sent = chats.filter((chat) => chat.dotId === dotId && chat.serverId && chat.agentId);
  const newest = [...sent].sort((a, b) => b.createdAt - a.createdAt)[0];
  return currentChat(sent, dotId, openDraftId) ?? newest ?? null;
}

/** Opens the Bot's task list; undefined where there is none to show, so nothing is offered. */
export function taskListOpener(
  chats: readonly DotChat[],
  dotId: string,
  openDraftId: string | null | undefined,
  edit: (dotId: string, group: "conversations") => void,
): (() => void) | undefined {
  return taskListChat(chats, dotId, openDraftId) ? () => edit(dotId, "conversations") : undefined;
}
