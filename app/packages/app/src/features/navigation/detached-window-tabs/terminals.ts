import { useCallback, useEffect, useState } from "react";
import { getDesktopHost } from "@/desktop/host";
import { collectAllTabs } from "@/stores/workspace-layout-store";
import { WorkspaceLayoutPersistedStateSchema } from "@/stores/workspace-layout-storage";
import { DETACHED_RECOVERY_PREFIX } from "@/workspace-tabs/detached-window-storage";
import type { WorkspaceTab } from "@/workspace-tabs/model";

// Covers the gap between this window removing a tab and the receiving window storing it.
const movingTerminalIds: string[] = [];

/** Call the returned release once the move has completed or rolled back. */
export function holdTerminalsDuringMove(tabs: readonly WorkspaceTab[]): () => void {
  const held = tabs.flatMap((tab) =>
    tab.target.kind === "terminal" ? [tab.target.terminalId] : [],
  );
  movingTerminalIds.push(...held);
  return () => {
    for (const terminalId of held.splice(0))
      movingTerminalIds.splice(movingTerminalIds.indexOf(terminalId), 1);
  };
}

function detachedWindowTokens(): string[] {
  if (typeof window === "undefined" || !window.localStorage) return [];
  return Object.keys(window.localStorage).flatMap((key) =>
    key.startsWith(DETACHED_RECOVERY_PREFIX) ? [key.slice(DETACHED_RECOVERY_PREFIX.length)] : [],
  );
}

/** Reads the layout copy a detached window keeps in shared storage. */
function terminalIdsStoredBy(token: string): string[] {
  const raw = window.localStorage.getItem(`${DETACHED_RECOVERY_PREFIX}${token}`);
  if (!raw) return [];
  try {
    const layout = JSON.parse(JSON.parse(raw).stores["workspace-layout-state"]);
    const { layoutByWorkspace } = WorkspaceLayoutPersistedStateSchema.parse(layout.state);
    return Object.values(layoutByWorkspace)
      .flatMap((entry) => collectAllTabs(entry.root))
      .flatMap((tab) => (tab.target.kind === "terminal" ? [tab.target.terminalId] : []));
  } catch {
    return [];
  }
}

const NONE_CLOSED: ReadonlySet<string> = new Set();

/**
 * Narrows the terminals a window may open on its own. A detached window shows only what was
 * moved into it, and other windows leave those terminals there until it closes. Opening a
 * terminal deliberately is unaffected.
 */
export function useTerminalAutoOpenFilter(): (terminalIds: readonly string[]) => string[] {
  const [closedTokens, setClosedTokens] = useState(NONE_CLOSED);

  useEffect(() => {
    const bridge = getDesktopHost()?.window;
    if (!bridge?.activeDetachedTabs || bridge.detachedTabToken) return;
    let disposed = false;
    const refresh = async () => {
      // Read the copies first: one written after main answers must not look closed.
      const stored = detachedWindowTokens();
      if (!stored.length) return;
      const active = new Set(await bridge.activeDetachedTabs!());
      const closed = stored.filter((token) => !active.has(token));
      if (disposed || !closed.length) return;
      // Tokens are never reused, so a closed window stays closed.
      setClosedTokens((previous) =>
        closed.every((token) => previous.has(token)) ? previous : new Set([...previous, ...closed]),
      );
    };
    // A window that cannot be confirmed closed keeps its terminals.
    const onFocus = () => void refresh().catch(() => undefined);
    onFocus();
    window.addEventListener("focus", onFocus);
    return () => {
      disposed = true;
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  return useCallback(
    (terminalIds) => {
      if (getDesktopHost()?.window?.detachedTabToken) return [];
      const held = new Set([
        ...movingTerminalIds,
        ...detachedWindowTokens()
          .filter((token) => !closedTokens.has(token))
          .flatMap(terminalIdsStoredBy),
      ]);
      return terminalIds.filter((terminalId) => !held.has(terminalId));
    },
    [closedTokens],
  );
}
