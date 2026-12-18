import { createContext, useContext, useLayoutEffect, type ReactNode } from "react";
import type { DaemonSessionSummary } from "@getpaseo/protocol/daemon-clients";
import { usePanelVisible } from "@/components/settings/panel-visibility";

/**
 * The Devices page shows one list: the host's live sessions and its paired-device records. The page
 * owns the sessions and the pairing section owns the records and every action on them, so the page
 * hands the sessions down and the pairing section draws the list.
 */
export interface DeviceListPage {
  /** False until the host has reported its sessions. Only then may a device be called offline. */
  known: boolean;
  /** Every session the host reports, including computers linked as hosts. */
  sessions: readonly DaemonSessionSummary[];
  /** Why sessions are not listed (loading, offline, no permission), when they are not. */
  status: ReactNode;
  /** The row for a client session that no pairing record claims. */
  renderSession: (session: DaemonSessionSummary) => ReactNode;
  describeSession: (session: DaemonSessionSummary) => string;
  /** The Connected hosts section, which sits under the list. */
  hosts: ReactNode;
  /** Takes over drawing the list and the hosts section. Returns the release. */
  claim: () => () => void;
}

export const DeviceListContext = createContext<DeviceListPage | null>(null);

/** While visible, the caller draws the page's list instead of the page. */
export function useDeviceListPage(): DeviceListPage | null {
  const page = useContext(DeviceListContext);
  const visible = usePanelVisible();
  const claim = page?.claim;
  useLayoutEffect(() => (visible ? claim?.() : undefined), [claim, visible]);
  return page;
}

/**
 * The sessions a pairing record owns: those the host admitted as that principal. A session routed
 * through another computer is a different device behind the same link, so it is never claimed.
 */
export function sessionsOfPrincipal(
  sessions: readonly DaemonSessionSummary[],
  principalId: string,
): DaemonSessionSummary[] {
  return sessions.filter((item) => item.principalId === principalId && !item.viaSessionId);
}
