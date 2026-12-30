import { useCallback } from "react";
import { ConnectorSheet } from "./sheet";
import type { AgentApps } from "./use-agent-apps";
import type { AppMentionSheetState } from "./use-app-mentions";

/** The Connections page's own sheet for one app, so connecting from a chat is the same flow. */
export function AppMentionSheet({ row, agentApps, close }: AppMentionSheetState) {
  const { manage, feedback } = agentApps;
  const handleManage = useCallback(
    (input: Parameters<AgentApps["manage"]>[1]) => manage(row, input),
    [manage, row],
  );
  return (
    <ConnectorSheet
      key={row.definition.id}
      row={row}
      computerName={agentApps.computerName}
      oauthOptions={agentApps.oauthOptions}
      active={agentApps.active}
      pending={agentApps.pendingId === row.definition.id}
      feedback={feedback?.connectorId === row.definition.id ? feedback : null}
      onClose={close}
      onManage={handleManage}
      onRecheck={agentApps.refresh}
    />
  );
}
