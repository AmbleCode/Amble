import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { getOpenAgentTabLabel } from "@getpaseo/protocol/agent-labels";
import { useEffect, useRef, useState } from "react";
import { getOrCreateClientId } from "@/utils/client-id";
import type { WorkspaceTab } from "@/workspace-tabs/model";

const EMPTY_TABS: readonly WorkspaceTab[] = [];
const RETRY_MS = 2_000;

function increment(value: number): number {
  return value + 1;
}

function collectAgentIds(tabs: readonly WorkspaceTab[]): Set<string> {
  return new Set(tabs.flatMap((tab) => (tab.target.kind === "agent" ? [tab.target.agentId] : [])));
}

export function trackClosedSheets(
  previous: ReadonlySet<string>,
  open: ReadonlySet<string>,
  pending: Set<string>,
): void {
  for (const id of previous) if (!open.has(id)) pending.add(id);
  for (const id of open) pending.delete(id);
}

/**
 * Transient sheets share open-conversation protection: once a sheet's agent is neither a sheet
 * nor an open tab, its open-tab label is released. A failed release retries until it lands.
 */
export function useReleaseClosedSheets(input: {
  client: DaemonClient | null;
  serverId: string;
  tabs: readonly WorkspaceTab[];
  sheetTabs?: readonly WorkspaceTab[];
  enabled: boolean;
}): void {
  const previousSheets = useRef<{ serverId: string; agentIds: Set<string> } | null>(null);
  const pendingSheetCloses = useRef(new Set<string>());
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [retryVersion, setRetryVersion] = useState(0);
  const sheetTabs = input.sheetTabs ?? EMPTY_TABS;

  useEffect(
    () => () => {
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    },
    [],
  );

  useEffect(() => {
    if (previousSheets.current?.serverId !== input.serverId) pendingSheetCloses.current.clear();
    const previous =
      previousSheets.current?.serverId === input.serverId
        ? previousSheets.current.agentIds
        : new Set<string>();
    const next = collectAgentIds(sheetTabs);
    trackClosedSheets(previous, collectAgentIds(input.tabs), pendingSheetCloses.current);
    previousSheets.current = { serverId: input.serverId, agentIds: next };
    const client = input.client;
    if (!client || !input.enabled || pendingSheetCloses.current.size === 0) return;
    let active = true;
    void (async () => {
      try {
        const clientId = await getOrCreateClientId();
        if (!active) return;
        const label = getOpenAgentTabLabel(clientId);
        for (const id of pendingSheetCloses.current) {
          if (!active) return;
          await client.updateAgent(id, { labels: { [label]: "false" } });
          if (active) pendingSheetCloses.current.delete(id);
        }
      } catch (error) {
        if (!active) return;
        console.warn("[OpenAgentTabLabels] Failed to release closed sheet", { error });
        retryTimerRef.current ??= setTimeout(() => {
          retryTimerRef.current = null;
          setRetryVersion(increment);
        }, RETRY_MS);
      }
    })();
    return () => {
      active = false;
    };
  }, [input.client, input.enabled, input.serverId, input.tabs, retryVersion, sheetTabs]);
}
