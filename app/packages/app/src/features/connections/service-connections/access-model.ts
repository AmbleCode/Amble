import type { ChannelAgentConnectionStatus } from "@getpaseo/protocol/channel-agent";
import type { ConnectorRiskKind, ConnectorRow } from "@getpaseo/protocol/connectors";
import type { SlackAgentConnectionStatus } from "@getpaseo/protocol/slack-agent";
import type { ServiceConnectionSummary } from "@getpaseo/protocol/messages";
import { connectorPermissionKinds } from "@/features/connections/connectors";
import { mergeConnectionEntries } from "./directory-model";

/** What agents may do with one connected app, read from what its owner reports. */
export interface Grant {
  id: string;
  name: string;
  /**
   * Account access. A saved token is told apart from a sign-in: Amble asks a sign-in for read
   * access only, but what a pasted token allows is decided where it was issued.
   */
  account: "canRead" | "token" | "signedInOnly" | "signInAgain" | null;
  /** Agent tools: the kinds of action they offer, or a sign-in that needs attention. */
  tools: { kind: "ready"; actions: ConnectorRiskKind[] } | { kind: "attention" } | null;
}

/** Apps that are connected, or were and now need the Owner. An app never connected is not listed. */
export function connectedGrants(
  connections: readonly ServiceConnectionSummary[],
  agentApps: readonly ConnectorRow[],
): Grant[] {
  return mergeConnectionEntries(connections, agentApps)
    .map(({ id, name, connection, agentApp }): Grant => {
      let account: Grant["account"] = null;
      if (connection?.status === "connected") {
        if (connection.contentReadable === false) account = "signedInOnly";
        else account = connection.authKind === "token" ? "token" : "canRead";
      } else if (connection?.status === "needs_reauth") account = "signInAgain";
      let tools: Grant["tools"] = null;
      const state = agentApp?.account.state;
      if (agentApp && state === "connected")
        tools = { kind: "ready", actions: connectorPermissionKinds(agentApp.definition) };
      else if (state === "needs-sign-in" || state === "failed") tools = { kind: "attention" };
      return { id, name, account, tools };
    })
    .filter((grant) => grant.account !== null || grant.tools !== null);
}

export type ChatReach =
  | { kind: "toolFree" }
  | { kind: "project" }
  | { kind: "bot" }
  /** A Slack agent with channels tied to projects, with or without direct messages. */
  | { kind: "slack"; chat: boolean; projects: number };

export interface ChatStarter {
  key: string;
  platform: string;
  on: boolean;
  /** `ownAccount` is the Slack agent; otherwise how many approved senders, and whether others can pair. */
  who: { kind: "ownAccount" } | { kind: "approved"; count: number; pairing: boolean };
  reach: ChatReach;
}

export function slackStarters(connections: readonly SlackAgentConnectionStatus[]): ChatStarter[] {
  return connections.map((connection) => ({
    key: `slack:${connection.connectionId}`,
    platform: "Slack",
    on: connection.enabled,
    who: { kind: "ownAccount" },
    reach: {
      kind: "slack",
      chat: connection.chatEnabled,
      projects: connection.channels.filter((channel) => channel.projectId !== null).length,
    },
  }));
}

export function channelStarters(
  connections: readonly ChannelAgentConnectionStatus[],
  platformName: (platform: ChannelAgentConnectionStatus["platform"]) => string,
): ChatStarter[] {
  return connections.map((connection) => {
    let reach: ChatReach = { kind: "toolFree" };
    if (connection.mode === "project") reach = { kind: "project" };
    else if (connection.bot) reach = { kind: "bot" };
    return {
      key: `chat:${connection.connectionId}`,
      platform: platformName(connection.platform),
      on: connection.enabled,
      who: {
        kind: "approved",
        count: connection.allowedUserIds.length,
        pairing: connection.dmPolicy === "pairing",
      },
      reach,
    };
  });
}
