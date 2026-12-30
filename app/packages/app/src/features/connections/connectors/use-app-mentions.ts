import { useCallback, useMemo, useState } from "react";
import { Keyboard } from "react-native";
import type { ConnectorRow } from "@getpaseo/protocol/connectors";
import { matchMentionApps } from "./app-mentions";
import { useAgentApps, type AgentApps } from "./use-agent-apps";

export interface AppMentionSheetState {
  row: ConnectorRow;
  agentApps: AgentApps;
  close(): void;
}

export interface AppMentions {
  /** Apps matching what was typed, best first. */
  matches: readonly ConnectorRow[];
  /** Opens the app's own sheet, where the Owner connects it. */
  connect(connectorId: string): void;
  sheet: AppMentionSheetState | null;
}

/**
 * The `@` menu's apps for one computer. The catalogue is read only while an `@` is being typed
 * or a sheet is open, and only an Owner on a supporting computer gets any rows.
 */
export function useAppMentions(input: { serverId: string; query: string | null }): AppMentions {
  const { serverId, query } = input;
  const [open, setOpen] = useState<{ serverId: string; connectorId: string } | null>(null);
  const openId = open?.serverId === serverId ? open.connectorId : null;
  const agentApps = useAgentApps(serverId, { enabled: query !== null || openId !== null });
  const { rows } = agentApps;
  const matches = useMemo(
    () => (query === null ? [] : matchMentionApps(rows, query)),
    [rows, query],
  );
  const connect = useCallback(
    (connectorId: string) => {
      Keyboard.dismiss();
      setOpen({ serverId, connectorId });
    },
    [serverId],
  );
  const close = useCallback(() => setOpen(null), []);
  const row = openId ? rows.find((candidate) => candidate.definition.id === openId) : undefined;
  return { matches, connect, sheet: row ? { row, agentApps, close } : null };
}
