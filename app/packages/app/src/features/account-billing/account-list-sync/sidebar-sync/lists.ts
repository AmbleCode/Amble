import type { AccountListEntries } from "@getpaseo/protocol/account-list-sync";
import type { SidebarSyncEntries, SidebarSyncValue } from "@getpaseo/protocol/sidebar-sync";
import { z } from "zod";
import { useSessionStore } from "@/stores/session-store";
import { useSidebarOrderStore } from "@/stores/sidebar-order-store";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { isDetachedPanelWindow } from "@/workspace-tabs/window-mode";
import type { SidebarPreferences } from "./model";

/**
 * Pins and list order, as entries of the host-owned sidebar document.
 *
 * A pin is one entry per pinned thing, so pins made on two devices merge. An order is one
 * entry per list, and is only stamped when somebody rearranges it: see `isLocalListGrowth`.
 */
const key = (...parts: string[]) => JSON.stringify(parts);
const orderKey = (scope: string, projectKey?: string) =>
  projectKey === undefined ? key("order", scope) : key("order", scope, projectKey);
/** Matches the protocol's string-array bound. A longer list stays on this device. */
const MAX_ORDER_KEYS = 1024;

function decode(encoded: string): string[] | null {
  try {
    const parts: unknown = JSON.parse(encoded);
    return Array.isArray(parts) && parts.every((part) => typeof part === "string") ? parts : null;
  } catch {
    return null;
  }
}

export function isListKey(encoded: string): boolean {
  const kind = decode(encoded)?.[0];
  return kind === "order" || kind === "pin";
}

function addOrder(result: SidebarPreferences, encoded: string, keys: readonly string[]) {
  if (keys.length > 0 && keys.length <= MAX_ORDER_KEYS) result[encoded] = [...keys];
}

export function readListPreferences(): SidebarPreferences {
  const result: SidebarPreferences = {};
  // Pins and order belong to the main window.
  if (isDetachedPanelWindow()) return result;
  const order = useSidebarOrderStore.getState();
  addOrder(result, orderKey("projects"), order.projectOrder);
  addOrder(result, orderKey("pinnedWorkspaces"), order.pinnedWorkspaceOrder);
  for (const [projectKey, keys] of Object.entries(order.workspaceOrderByProject))
    addOrder(result, orderKey("workspaces", projectKey), keys);
  for (const projectKey of order.pinnedProjectKeys)
    result[key("pin", "project", projectKey)] = true;
  const pinnedChats = useWorkspaceLayoutStore.getState().pinnedAgentIdsByWorkspace;
  for (const [workspaceKey, agentIds] of Object.entries(pinnedChats))
    for (const agentId of agentIds) result[key("pin", "chat", workspaceKey, agentId)] = true;
  return result;
}

/**
 * The sidebar adds projects and workspaces to their lists by itself as it discovers them. That
 * is not a rearrangement: stamping it would let a newly installed device replace everyone's
 * order with its default one. True when `after` is `before` with keys only added.
 */
export function isLocalListGrowth(
  encoded: string,
  before: SidebarSyncValue,
  after: SidebarSyncValue,
): boolean {
  const parts = decode(encoded);
  if (parts?.[0] !== "order" || (parts[1] !== "projects" && parts[1] !== "workspaces"))
    return false;
  if (!Array.isArray(after) || (before !== null && !Array.isArray(before))) return false;
  const previous = (before ?? []) as string[];
  const known = new Set(previous);
  const kept = (after as string[]).filter((item) => known.has(item));
  return kept.length === previous.length && kept.every((item, index) => item === previous[index]);
}

const equalKeys = (left: readonly string[], right: readonly string[]) =>
  left.length === right.length && left.every((item, index) => item === right[index]);

/** The synced arrangement, plus whatever only this device knows about. */
function mergeOrder(synced: readonly string[], local: readonly string[], newFirst: boolean) {
  const known = new Set(synced);
  const extra = local.filter((item) => !known.has(item));
  return newFirst ? [...extra, ...synced] : [...synced, ...extra];
}

function chatIsKnown(workspaceKey: string, agentId: string): boolean {
  for (const [serverId, session] of Object.entries(useSessionStore.getState().sessions)) {
    const agent = session.agents.get(agentId);
    if (
      agent?.workspaceId &&
      buildWorkspaceTabPersistenceKey({ serverId, workspaceId: agent.workspaceId }) === workspaceKey
    )
      return true;
  }
  return false;
}

function applyOrder(parts: string[], value: SidebarSyncValue) {
  const parsed = z.array(z.string()).safeParse(value);
  if (!parsed.success) return;
  const state = useSidebarOrderStore.getState();
  const [, scope, projectKey] = parts;
  if (scope === "projects" && parts.length === 2) {
    const next = mergeOrder(parsed.data, state.projectOrder, false);
    if (!equalKeys(next, state.projectOrder)) state.setProjectOrder(next);
  } else if (scope === "pinnedWorkspaces" && parts.length === 2) {
    const next = mergeOrder(parsed.data, state.pinnedWorkspaceOrder, false);
    if (!equalKeys(next, state.pinnedWorkspaceOrder)) state.setPinnedWorkspaceOrder(next);
  } else if (scope === "workspaces" && parts.length === 3) {
    const local = state.getWorkspaceOrder(projectKey);
    const next = mergeOrder(parsed.data, local, true);
    if (!equalKeys(next, local)) state.setWorkspaceOrder(projectKey, next);
  }
}

function applyProjectPin(projectKey: string, pinned: boolean) {
  const current = useSidebarOrderStore.getState().pinnedProjectKeys;
  if (current.includes(projectKey) === pinned) return;
  useSidebarOrderStore.setState({
    pinnedProjectKeys: pinned
      ? [...current, projectKey]
      : current.filter((item) => item !== projectKey),
  });
}

function applyChatPin(workspaceKey: string, agentId: string, pinned: boolean) {
  const all = useWorkspaceLayoutStore.getState().pinnedAgentIdsByWorkspace;
  if ((all[workspaceKey]?.has(agentId) === true) === pinned) return;
  // Wait until this device can see the chat on its host; `reapply` brings us back.
  if (pinned && !chatIsKnown(workspaceKey, agentId)) return;
  const next = new Set(all[workspaceKey] ?? []);
  if (pinned) next.add(agentId);
  else next.delete(agentId);
  useWorkspaceLayoutStore.setState({
    pinnedAgentIdsByWorkspace: { ...all, [workspaceKey]: next },
  });
}

/** Applies only what the entries mention. A missing entry never clears a pin or an order. */
export function applyListPreferences(entries: SidebarSyncEntries): void {
  if (isDetachedPanelWindow()) return;
  for (const [encoded, { value }] of Object.entries(entries)) {
    const parts = decode(encoded);
    if (!parts) continue;
    if (parts[0] === "order") applyOrder(parts, value);
    else if (parts[0] === "pin" && (value === true || value === null)) {
      if (parts[1] === "project" && parts.length === 3) applyProjectPin(parts[2], value === true);
      else if (parts[1] === "chat" && parts.length === 4)
        applyChatPin(parts[2], parts[3], value === true);
    }
  }
}

export function subscribeListPreferences(listener: () => void): () => void {
  const stops = [
    useSidebarOrderStore.subscribe(listener),
    useWorkspaceLayoutStore.subscribe((state, previous) => {
      if (state.pinnedAgentIdsByWorkspace !== previous.pinnedAgentIdsByWorkspace) listener();
    }),
  ];
  return () => stops.forEach((stop) => stop());
}

/** What an account saved under the older account-based list sync, in this document's shape. */
export function preferencesFromAccountLists(entries: AccountListEntries): SidebarPreferences {
  const result: SidebarPreferences = {};
  for (const entry of Object.values(entries)) {
    if (entry.kind === "chat") {
      if (entry.pinned) result[key("pin", "chat", entry.workspaceKey, entry.agentId)] = true;
    } else if (entry.scope === "pinnedProjects") {
      for (const projectKey of entry.keys) result[key("pin", "project", projectKey)] = true;
    } else if (entry.scope === "workspaces") {
      if (entry.projectKey) addOrder(result, orderKey("workspaces", entry.projectKey), entry.keys);
    } else {
      addOrder(result, orderKey(entry.scope), entry.keys);
    }
  }
  return result;
}
