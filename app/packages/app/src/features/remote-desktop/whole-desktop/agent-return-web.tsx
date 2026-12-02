import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import { useSessionStore } from "@/stores/session-store";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { collectAllPanes, collectAllTabs } from "@/stores/workspace-layout-actions";
import { canReturnToDesktopAgent, captureDesktopAgentReturnState } from "./agent-return-state";
import type { DesktopAgentReturnTarget } from "./agent-return-target";
import type { WorkspaceTab } from "@/workspace-tabs/model";

/**
 * The workspace that owns the desktop tab. A host-only desktop route has no
 * workspace, so it never publishes a scope and keeps its own Back action.
 */
export interface DesktopAgentReturnScope {
  serverId: string;
  workspaceId: string;
}

const DesktopAgentReturnContext = createContext<DesktopAgentReturnScope | null>(null);

export function DesktopAgentReturnScopeProvider({
  serverId,
  workspaceId,
  children,
}: DesktopAgentReturnScope & { children: ReactNode }) {
  const scope = useMemo(() => ({ serverId, workspaceId }), [serverId, workspaceId]);
  return <DesktopAgentReturnContext value={scope}>{children}</DesktopAgentReturnContext>;
}

export function useDesktopAgentReturnScope(): DesktopAgentReturnScope | null {
  return useContext(DesktopAgentReturnContext);
}

function isAgentOrDraftTab(tab: WorkspaceTab): boolean {
  return tab.target.kind === "agent" || tab.target.kind === "draft";
}

/**
 * Resolves the one tab this viewer may return to, preferring identity over
 * guessing. Nothing here starts an agent, creates a draft, or looks at another
 * computer's workspace.
 *
 * Order: a tab the person has focused in a visible pane, then this host's focused
 * Agent when it names an existing visible tab here, then a workspace showing exactly
 * one Agent or draft. Several candidates with no known identity resolve to nothing,
 * so the viewer offers its own controls instead of an arbitrary conversation.
 */
export function resolveDesktopAgentReturnTarget(
  serverId: string,
  selection: DesktopAgentReturnScope,
  focusedAgentId: string | null,
): DesktopAgentReturnTarget | null {
  // The feature's own helper is the authorization gate: it resolves only while
  // this host still grants the workspace.
  if (!captureDesktopAgentReturnState(serverId, selection)) return null;
  const workspaceKey = `${selection.serverId}:${selection.workspaceId}`;
  const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey];
  if (selection.serverId !== serverId || !layout) return null;
  const visiblePanes = collectAllPanes(layout.root).filter((pane) => pane.hidden !== true);
  // Only conversations the person can already see are candidates; a hidden pane
  // holds none of them.
  const visibleTabIds = new Set(visiblePanes.flatMap((pane) => pane.tabIds));
  const agents = collectAllTabs(layout.root).filter(
    (tab) => isAgentOrDraftTab(tab) && visibleTabIds.has(tab.tabId),
  );
  const focusedPane = visiblePanes.find((pane) => pane.id === layout.focusedPaneId);
  const focused =
    agents.find((tab) => tab.tabId === focusedPane?.focusedTabId) ??
    agents.find((tab) => visiblePanes.some((pane) => pane.focusedTabId === tab.tabId));
  if (focused) return { ...selection, tabId: focused.tabId };
  const sessionAgent = focusedAgentId
    ? agents.find((tab) => tab.target.kind === "agent" && tab.target.agentId === focusedAgentId)
    : undefined;
  if (sessionAgent) return { ...selection, tabId: sessionAgent.tabId };
  const only = agents.length === 1 ? agents[0] : undefined;
  return only ? { ...selection, tabId: only.tabId } : null;
}

export interface DesktopAgentReturnAction {
  /** The exact existing Agent or draft tab this viewer captured when it opened. */
  target: DesktopAgentReturnTarget | null;
  /** False whenever the captured tab was closed or the workspace lost access. */
  available: boolean;
  /** Focuses the captured tab. Returns false when that destination is unavailable. */
  returnToAgent(): boolean;
}

/**
 * Capture once per viewer entry, including null. Hidden focus changes never
 * fill in an initially unavailable target; stale entry callbacks fail closed.
 */
export function useDesktopAgentReturnAction(
  serverId: string,
  scope: DesktopAgentReturnScope | null,
  viewerIdentity?: string,
): DesktopAgentReturnAction {
  const scopeServerId = scope?.serverId ?? null;
  const scopeWorkspaceId = scope?.workspaceId ?? null;
  const workspaceKey =
    scopeServerId && scopeWorkspaceId ? `${scopeServerId}:${scopeWorkspaceId}` : null;
  // Only the facts the resolution reads are subscribed. The session object itself
  // changes on every agent event and would re-render a live viewer for nothing.
  const canWrite = useSessionStore((state) =>
    Boolean(state.sessions[serverId]?.serverInfo?.permissions?.includes("workspace.write")),
  );
  const workspaceLoaded = useSessionStore((state) =>
    Boolean(
      scopeServerId &&
      scopeWorkspaceId &&
      state.sessions[scopeServerId]?.workspaces.has(scopeWorkspaceId),
    ),
  );
  const focusedAgentId = useSessionStore(
    (state) => state.sessions[serverId]?.focusedAgentId ?? null,
  );
  const layout = useWorkspaceLayoutStore((state) =>
    workspaceKey ? state.layoutByWorkspace[workspaceKey] : undefined,
  );
  const resolved = useMemo(
    () =>
      scopeServerId && scopeWorkspaceId && canWrite && workspaceLoaded && layout
        ? resolveDesktopAgentReturnTarget(
            serverId,
            { serverId: scopeServerId, workspaceId: scopeWorkspaceId },
            focusedAgentId,
          )
        : null,
    [canWrite, focusedAgentId, layout, scopeServerId, scopeWorkspaceId, serverId, workspaceLoaded],
  );
  const captured = useRef<{ key: string | null; target: DesktopAgentReturnTarget | null } | null>(
    null,
  );
  const entryKey = JSON.stringify([serverId, workspaceKey, viewerIdentity]);
  if (!captured.current || captured.current.key !== entryKey) {
    // An unavailable entry target is also final; hidden focus cannot fill it in.
    captured.current = { key: entryKey, target: resolved };
  }
  const entry = captured.current;
  const mounted = useRef(true);
  useEffect(() => {
    const lifecycle = mounted;
    lifecycle.current = true;
    return () => {
      lifecycle.current = false;
    };
  }, []);
  const target = captured.current?.target ?? null;
  const available = Boolean(target && canReturnToDesktopAgent(serverId, target));
  const returnToAgent = useCallback(() => {
    if (
      !mounted.current ||
      captured.current !== entry ||
      !target ||
      !canReturnToDesktopAgent(serverId, target)
    )
      return false;
    useWorkspaceLayoutStore
      .getState()
      .focusTab(`${target.serverId}:${target.workspaceId}`, target.tabId);
    return true;
  }, [entry, serverId, target]);
  return useMemo(() => ({ target, available, returnToAgent }), [available, returnToAgent, target]);
}
