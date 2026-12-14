import type { ReactNode } from "react";
import { LYRE_ROUTING_PROVIDER_ID } from "@getpaseo/protocol/amble-routing";
import type { ProviderSelectorProvider } from "@/provider-selection/provider-selection";

/**
 * Types and tiny pure helpers for the Chords Bot panel. The panel is a view: every value comes
 * from props and every control calls a callback, so nothing here fetches or decides authority.
 */

export type BotPanelSettingsGroup = "models" | "computer" | "spaces" | "capabilities" | "all";
export type BotPanelActivityKind = "running" | "schedules" | "responsibilities" | "memories";
export type BotPanelSectionId =
  | "model"
  | "backups"
  | "computer"
  | "capabilities"
  | "activity"
  | "chat";
/** Sections plus the two inner disclosures whose open state must also survive re-renders. */
export type BotPanelDisclosureKey = BotPanelSectionId | "continue" | "earlier";
export type BotPanelDisclosureState = Record<BotPanelDisclosureKey, boolean>;

export const BOT_PANEL_SECTIONS: readonly BotPanelSectionId[] = [
  "model",
  "backups",
  "computer",
  "capabilities",
  "activity",
  "chat",
];

export const DEFAULT_DISCLOSURE: BotPanelDisclosureState = {
  model: true,
  backups: true,
  computer: true,
  capabilities: false,
  activity: false,
  chat: false,
  continue: false,
  earlier: false,
};

export type BotSwitchState = "idle" | "pending" | "error" | "unsupported";
export type BotModelStatus = "ready" | "working" | "attention" | "unavailable";

export interface BotPanelBot {
  id: string;
  name: string;
  /** Optional line under the name, for example the bot's role. */
  subtitle?: string;
  /** Mascot or other avatar. Falls back to the first letter of the name. */
  avatar?: ReactNode;
}

export interface BotPanelCurrentModel {
  providerId: string;
  /** The host provider id of the connection this chat is using. */
  keyId: string;
  modelId: string;
  providerLabel: string;
  /** The connection name, for example "Primary key". Shown as "Provider \u00b7 Key". */
  keyLabel?: string;
  modelLabel: string;
  status: BotModelStatus;
  /** Words next to the status dot. The dot is never the only signal. */
  statusLabel?: string;
}

export interface BotPanelModelOption {
  id: string;
  label: string;
}

export type BotKeyKind = "account" | "api-key" | "built-in";

/** One connection of a provider: a sign-in, a saved API key or a built-in one. */
export interface BotPanelKey {
  /** The host provider id of this connection. It is the continue target. */
  id: string;
  label: string;
  kind: BotKeyKind;
  /** A masked key tail or an account name. Never a secret. */
  detail?: string;
  available: boolean;
  unavailableReason?: string;
  models: BotPanelModelOption[];
}

export interface BotPanelProvider {
  id: string;
  label: string;
  available: boolean;
  unavailableReason?: string;
  keys: BotPanelKey[];
}

/** Short names, matching the data shape the host wiring was given. */
export type PanelModel = BotPanelModelOption;
export type PanelKey = BotPanelKey;
export type PanelProvider = BotPanelProvider;

export interface BotPanelTarget {
  providerId: string;
  keyId: string;
  modelId: string;
}

export type BotBackupMode = "routing" | "automatic" | "off" | "unavailable";
export type BotBackupEntryState = "active" | "standby" | "failed" | "cooldown";

export interface BotBackupEntry {
  id: string;
  label: string;
  providerLabel: string;
  enabled: boolean;
  state: BotBackupEntryState;
  note?: string;
}

export interface BotBackupFailover {
  from: string;
  to: string;
  /** Epoch milliseconds. */
  at: number;
}

export interface BotPanelBackups {
  mode: BotBackupMode;
  reason?: string;
  entries: BotBackupEntry[];
  failoverHappened?: BotBackupFailover;
  /** `bot` when this Bot holds its own ordered subset; `host` (or absent) uses the host list. */
  scope?: "host" | "bot";
  onToggleScope?: () => void;
  /** The caller allows turning Amble Routing on for this chat. */
  canEnableRouting?: boolean;
}

export interface BotPanelRow {
  id: string;
  group: Exclude<BotPanelSettingsGroup, "all">;
  label: string;
  value: string;
}

export type BotCapabilityId = "research" | "memory" | "connections" | "browser";

export interface BotPanelCapability {
  id: BotCapabilityId;
  label: string;
  value: string;
}

export interface BotPanelActivity {
  /** Null while the count is still loading. */
  running: number | null;
  schedules: number | null;
  responsibilities: number | null;
  memories: number | null;
}

export interface BotPanelEarlierChat {
  id: string;
  title: string;
  /** Epoch milliseconds. */
  updatedAt: number;
}

export interface BotPanelModelPicker {
  providers: ProviderSelectorProvider[];
  serverId: string | null;
  isLoading: boolean;
  /** Refreshes the host list when the picker opens, as the composer does. */
  onOpen?: () => void;
}

export interface BotPanelProps {
  bot: BotPanelBot;
  /** Compact layouts render as sheet content with a close button. Defaults to the form factor. */
  compact?: boolean;
  onClose?: () => void;

  model: BotPanelCurrentModel;
  providers: BotPanelProvider[];
  /**
   * The composer's own model picker and provider list. `providers` above only maps a pick back
   * to its provider and key; the choices the person sees come from here.
   */
  modelPicker: BotPanelModelPicker;
  switchState: BotSwitchState;
  errorMessage?: string;
  /**
   * Deprecated alias. Without `onSelectModel`, called with (keyId, modelId) when a pick is under
   * a different provider.
   */
  onContinueOn?: (keyId: string, modelId: string) => void;
  /**
   * Called for every pick. The same key is an ordinary model change; another key or provider
   * continues this chat there. Picking the current provider, key and model does nothing.
   */
  onSelectModel?: (target: BotPanelTarget) => void;
  /** Adds a quiet "Connect a provider" button under the model card. */
  onConnectProvider?: () => void;

  backups: BotPanelBackups;
  onToggleBackupEntry: (id: string, enabled: boolean) => void;
  onMoveBackupEntry: (id: string, direction: "up" | "down") => void;
  onSetBackupMode?: (mode: "routing") => void;

  rows: BotPanelRow[];
  capabilities: BotPanelCapability[];
  activity: BotPanelActivity;
  onOpenSettings: (group: BotPanelSettingsGroup) => void;
  onOpenActivity: (kind: BotPanelActivityKind) => void;
  onOpenLearning?: () => void;
  onOpenApps?: () => void;

  /** Hidden when undefined. The caller confirms before clearing. */
  onClearContext?: () => void;
  clearContextUnavailableReason?: string;
  earlierChats: BotPanelEarlierChat[];
  onOpenEarlierChat: (id: string) => void;
  /** When given, each earlier conversation gets an options menu with a stop-and-delete action. */
  onDeleteEarlierChat?: (id: string) => void;

  /** Open sections used the first time the panel mounts. Later changes never reset the user. */
  defaultDisclosure?: Partial<BotPanelDisclosureState>;
  /** Reports every disclosure change, so a host can restore it when the panel mounts again. */
  onDisclosureChange?: (state: BotPanelDisclosureState) => void;
  /** Clock for relative times. Defaults to Date.now(); tests pass a fixed value. */
  now?: number;
}

export function initialDisclosure(
  overrides?: Partial<BotPanelDisclosureState>,
): BotPanelDisclosureState {
  return { ...DEFAULT_DISCLOSURE, ...overrides };
}

export type BotPanelTime =
  | { kind: "now" }
  | { kind: "minutes" | "hours" | "days"; count: number }
  | { kind: "date"; at: number };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Coarse relative time. A timestamp in the future reads as "now", never as a negative age. */
export function describeTime(at: number, now: number): BotPanelTime {
  const age = Math.max(0, now - at);
  if (age < MINUTE) return { kind: "now" };
  if (age < HOUR) return { kind: "minutes", count: Math.floor(age / MINUTE) };
  if (age < DAY) return { kind: "hours", count: Math.floor(age / HOUR) };
  if (age < 7 * DAY) return { kind: "days", count: Math.floor(age / DAY) };
  return { kind: "date", at };
}

export function formatCount(value: number | null): string {
  if (value === null || !Number.isFinite(value) || value < 0) return "-";
  return value > 99 ? "99+" : String(Math.floor(value));
}

export function newestFirst(chats: readonly BotPanelEarlierChat[]): BotPanelEarlierChat[] {
  return [...chats].sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
}

export function canMoveEntry(
  entries: readonly BotBackupEntry[],
  id: string,
  direction: "up" | "down",
): boolean {
  const index = entries.findIndex((entry) => entry.id === id);
  if (index < 0) return false;
  return direction === "up" ? index > 0 : index < entries.length - 1;
}

/** Pure reorder, used by callers that keep the list and by the tests. */
export function moveEntry(
  entries: readonly BotBackupEntry[],
  id: string,
  direction: "up" | "down",
): BotBackupEntry[] {
  if (!canMoveEntry(entries, id, direction)) return [...entries];
  const index = entries.findIndex((entry) => entry.id === id);
  const target = direction === "up" ? index - 1 : index + 1;
  const next = [...entries];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export function activeEntry(entries: readonly BotBackupEntry[]): BotBackupEntry | undefined {
  return entries.find((entry) => entry.state === "active");
}

export interface BackupsView {
  /** The ordered list is drawn. Unavailable backups show only the reason. */
  showList: boolean;
  /** Per-entry controls act. Off and Automatic keep the list readable but inert. */
  listEditable: boolean;
  /** Which single mode action, if any, the panel offers. */
  action: "enable" | "replace" | null;
  /** Failover is only worth showing while the list is live. */
  showFailover: boolean;
}

export function backupsView(backups: BotPanelBackups, canSetMode: boolean): BackupsView {
  const { mode, entries } = backups;
  const showList = mode !== "unavailable" && entries.length > 0;
  const listEditable = mode === "routing";
  let action: BackupsView["action"] = null;
  if (canSetMode && backups.canEnableRouting === true) {
    if (mode === "off") action = "enable";
    else if (mode === "automatic") action = "replace";
  }
  return {
    showList,
    listEditable,
    action,
    // A failover only happened if the record exists; never infer one from entry states.
    showFailover: Boolean(backups.failoverHappened) && mode === "routing",
  };
}

export interface SwitchView {
  disabled: boolean;
  pending: boolean;
  unsupported: boolean;
  showError: boolean;
}

export function switchView(state: BotSwitchState, errorMessage?: string): SwitchView {
  return {
    disabled: state === "pending" || state === "unsupported",
    pending: state === "pending",
    unsupported: state === "unsupported",
    showError: state === "error" && Boolean(errorMessage?.trim()),
  };
}

export interface SelectorView {
  /** The whole model card is inert. */
  disabled: boolean;
  pending: boolean;
  unsupported: boolean;
  showError: boolean;
  /** Only the current key can be picked: the host cannot continue a chat elsewhere. */
  currentKeyOnly: boolean;
}

/**
 * The model selector. An unsupported host cannot continue a chat on another key or provider,
 * but picks under the current key are ordinary model changes, so the card stays usable when
 * the caller supplied `onSelectModel`.
 */
export function selectorView(
  state: BotSwitchState,
  errorMessage: string | undefined,
  hasSelectModel: boolean,
): SelectorView {
  const base = switchView(state, errorMessage);
  return {
    disabled: base.pending || (base.unsupported && !hasSelectModel),
    pending: base.pending,
    unsupported: base.unsupported,
    showError: base.showError,
    currentKeyOnly: base.unsupported,
  };
}

type Current = Pick<BotPanelCurrentModel, "providerId" | "keyId" | "modelId">;

export function isCurrentTarget(current: Current, target: BotPanelTarget): boolean {
  return (
    current.providerId === target.providerId &&
    current.keyId === target.keyId &&
    current.modelId === target.modelId
  );
}

export type PickAction = "none" | "select" | "continue";

/**
 * What a pick does: nothing for the current model, `onSelectModel` when present, otherwise the
 * deprecated continue alias for a different provider.
 */
export function pickAction(
  current: Current,
  target: BotPanelTarget,
  hasSelectModel: boolean,
  hasContinueAlias: boolean,
): PickAction {
  if (isCurrentTarget(current, target)) return "none";
  if (hasSelectModel) return "select";
  if (hasContinueAlias && target.providerId !== current.providerId) return "continue";
  return "none";
}

/**
 * The Bot panel uses the composer's own model picker over the composer's own provider list. The
 * only change is that a provider this chat cannot move to stays in the list, shown through the
 * picker's unavailable-provider row with the reason, instead of being hidden: Amble Routing is a
 * Backups setting rather than a model target, and a host without connection switching can only
 * change the model under the current connection.
 */
export function pickerProvidersForBot(
  providers: readonly ProviderSelectorProvider[],
  input: {
    currentKeyId: string;
    currentKeyOnly: boolean;
    routingReason: string;
    unsupportedReason: string;
  },
): ProviderSelectorProvider[] {
  return providers.map((provider) => {
    const holdsCurrent =
      provider.id === input.currentKeyId ||
      (provider.modelSelection.kind === "models" &&
        provider.modelSelection.rows.some((row) => row.provider === input.currentKeyId));
    if (holdsCurrent) return provider;
    if (provider.id === LYRE_ROUTING_PROVIDER_ID) {
      return { ...provider, modelSelection: { kind: "error", message: input.routingReason } };
    }
    if (input.currentKeyOnly) {
      return { ...provider, modelSelection: { kind: "error", message: input.unsupportedReason } };
    }
    return provider;
  });
}

/** Maps a pick in the composer's picker (host provider id and model) to the panel's target. */
export function targetForPick(
  providers: readonly BotPanelProvider[],
  keyId: string,
  modelId: string,
): BotPanelTarget | null {
  for (const provider of providers) {
    if (provider.keys.some((key) => key.id === keyId)) {
      return { providerId: provider.id, keyId, modelId };
    }
  }
  return null;
}

/** The card subtitle: "Provider \u00b7 Key" when the connection has a name. */
export function modelSubtitle(
  model: Pick<BotPanelCurrentModel, "providerLabel" | "keyLabel">,
): string {
  const key = model.keyLabel?.trim();
  return key ? `${model.providerLabel} \u00b7 ${key}` : model.providerLabel;
}

/** Collapsed summary for Backups, for example "Routing, 3". */
export function backupsSummaryCount(backups: BotPanelBackups): number | null {
  if (backups.mode === "routing" || backups.mode === "automatic") {
    return backups.entries.length > 0 ? backups.entries.length : null;
  }
  return null;
}

export function initialLetter(name: string): string {
  const first = Array.from(name.trim())[0];
  return first ? first.toUpperCase() : "?";
}
