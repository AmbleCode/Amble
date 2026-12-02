import {
  accountListEntryKey,
  type AccountListEntries,
  type AccountListEntry,
} from "@getpaseo/protocol/account-list-sync";
import { collectAllTabs, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { useSidebarOrderStore } from "@/stores/sidebar-order-store";
import { useSessionStore } from "@/stores/session-store";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";

export function readDeviceLists(): AccountListEntries {
  const entries: AccountListEntries = {};
  const add = (entry: AccountListEntry) => {
    entries[accountListEntryKey(entry)] = entry;
  };
  const state = useWorkspaceLayoutStore.getState();
  const workspaceKeys = new Set([
    ...Object.keys(state.layoutByWorkspace),
    ...Object.keys(state.hiddenAgentIdsByWorkspace),
    ...Object.keys(state.pinnedAgentIdsByWorkspace),
    ...Object.keys(state.movedAgentIdsByWorkspace),
  ]);
  for (const workspaceKey of workspaceKeys) {
    const layout = state.layoutByWorkspace[workspaceKey];
    const open = new Set(
      layout
        ? collectAllTabs(layout.root).flatMap((tab) =>
            tab.target.kind === "agent" ? [tab.target.agentId] : [],
          )
        : [],
    );
    const hidden = state.hiddenAgentIdsByWorkspace[workspaceKey] ?? new Set<string>();
    const pinned = state.pinnedAgentIdsByWorkspace[workspaceKey] ?? new Set<string>();
    const moved = state.movedAgentIdsByWorkspace[workspaceKey] ?? new Set<string>();
    for (const agentId of new Set([...open, ...hidden, ...pinned, ...moved]))
      add({
        kind: "chat",
        workspaceKey,
        agentId,
        // A moved view remains open in another window. Older account clients
        // must not interpret its local source exclusion as a shared close.
        open: open.has(agentId) || moved.has(agentId),
        hidden: hidden.has(agentId) && !moved.has(agentId),
        pinned: pinned.has(agentId),
      });
  }
  const order = useSidebarOrderStore.getState();
  add({ kind: "order", scope: "projects", keys: order.projectOrder });
  add({ kind: "order", scope: "pinnedProjects", keys: order.pinnedProjectKeys });
  add({ kind: "order", scope: "pinnedWorkspaces", keys: order.pinnedWorkspaceOrder });
  for (const [projectKey, keys] of Object.entries(order.workspaceOrderByProject))
    add({ kind: "order", scope: "workspaces", projectKey, keys });
  return entries;
}

function canOpenChat(entry: Extract<AccountListEntry, { kind: "chat" }>): boolean {
  for (const [serverId, session] of Object.entries(useSessionStore.getState().sessions)) {
    const agent = session.agents.get(entry.agentId);
    if (
      agent?.workspaceId &&
      buildWorkspaceTabPersistenceKey({ serverId, workspaceId: agent.workspaceId }) ===
        entry.workspaceKey
    )
      return true;
  }
  return false;
}
/** Changes presentation through the existing owners. Never archives, stops, pairs or navigates. */
export function applyDeviceLists(entries: AccountListEntries, restoring = false): void {
  const order = useSidebarOrderStore.getState();
  const local = readDeviceLists();
  const applied = restoring ? entries : includeMissingOrderResets(entries, local);
  for (const [key, entry] of Object.entries(applied)) {
    if (JSON.stringify(local[key]) === JSON.stringify(entry)) continue;
    if (entry.kind === "order") {
      if (entry.scope === "projects") order.setProjectOrder(entry.keys);
      else if (entry.scope === "pinnedWorkspaces") order.setPinnedWorkspaceOrder(entry.keys);
      else if (entry.scope === "pinnedProjects")
        useSidebarOrderStore.setState({ pinnedProjectKeys: entry.keys });
      else if (entry.projectKey) order.setWorkspaceOrder(entry.projectKey, entry.keys);
      continue;
    }
    if (!restoring && !canOpenChat(entry)) continue;
    // Old cached/account open/hidden entries cannot override the host directory.
    const current = useWorkspaceLayoutStore.getState();
    const pinned = new Set(current.pinnedAgentIdsByWorkspace[entry.workspaceKey] ?? []);
    if (entry.pinned) pinned.add(entry.agentId);
    else pinned.delete(entry.agentId);
    useWorkspaceLayoutStore.setState({
      pinnedAgentIdsByWorkspace: {
        ...current.pinnedAgentIdsByWorkspace,
        [entry.workspaceKey]: pinned,
      },
    });
  }
}
function includeMissingOrderResets(entries: AccountListEntries, local: AccountListEntries) {
  const applied = { ...entries };
  for (const [key, entry] of Object.entries(local)) {
    // Missing account chat state is not a close gesture. The authorized host
    // may have just supplied a chat that no account device has seen yet.
    if (!(key in applied) && entry.kind === "order") applied[key] = { ...entry, keys: [] };
  }
  return applied;
}

export function subscribeDeviceLists(listener: () => void): () => void {
  const stops = [
    useWorkspaceLayoutStore.subscribe(listener),
    useSidebarOrderStore.subscribe(listener),
  ];
  return () => stops.forEach((stop) => stop());
}
export function restoreDeviceLists(backup: AccountListEntries): void {
  const current = readDeviceLists();
  // Restore independent pins/order without changing host-owned chat visibility.
  for (const [key, entry] of Object.entries(current))
    if (!(key in backup))
      current[key] =
        entry.kind === "chat"
          ? { ...entry, open: false, hidden: false, pinned: false }
          : { ...entry, keys: [] };
  applyDeviceLists({ ...current, ...backup }, true);
  const projects = new Set(
    Object.values(backup).flatMap((entry) =>
      entry.kind === "order" && entry.scope === "workspaces" && entry.projectKey
        ? [entry.projectKey]
        : [],
    ),
  );
  const state = useSidebarOrderStore.getState();
  useSidebarOrderStore.setState({
    workspaceOrderByProject: Object.fromEntries(
      Object.entries(state.workspaceOrderByProject).filter(([key]) => projects.has(key)),
    ),
  });
}
