import type { ChannelAgentConnectionStatus } from "@getpaseo/protocol/channel-agent";
import type { McpOauthState, McpServerSummary } from "@getpaseo/protocol/mcp-registry";
import type { SlackAgentConnectionStatus } from "@getpaseo/protocol/slack-agent";

/** Connections this page holds besides the app cards, in the order they are listed. */
export const CONNECTED_GROUPS = [
  "passwordManagers",
  "signIns",
  "chatApps",
  "peers",
  "tools",
] as const;
export type ConnectedGroup = (typeof CONNECTED_GROUPS)[number];

export type ConnectedDetail =
  | { kind: "unlocked" }
  | { kind: "locked" }
  | { kind: "username"; username: string }
  | { kind: "slack"; channels: number }
  | { kind: "online" }
  | { kind: "peer" }
  | { kind: "signedIn" }
  | { kind: "keySaved" };

export interface ConnectedItem {
  key: string;
  group: ConnectedGroup;
  name: string;
  detail: ConnectedDetail;
}

export interface ConnectedSources {
  passwordManagers?: readonly {
    id: "1password" | "bitwarden";
    detected: boolean;
    enabled: boolean;
    unlocked: boolean;
  }[];
  signIns?: readonly { origin: string; username: string }[];
  slack?: readonly SlackAgentConnectionStatus[];
  chatApps?: readonly ChannelAgentConnectionStatus[];
  a2a?: { enabled: boolean; peers: readonly { peerId: string; name: string }[] };
  tools?: {
    servers: readonly McpServerSummary[];
    oauth: Readonly<Record<string, McpOauthState>>;
  };
}

const PASSWORD_MANAGER_NAMES = { "1password": "1Password", bitwarden: "Bitwarden" } as const;

/** A connected app's own server; its app card already counts it (ADR-0161). */
const APP_SERVER_PREFIX = "amble-connector-";

/** The host reports a sign-in, or holds a key for a server that needs no sign-in. */
function toolDetail(
  server: McpServerSummary,
  state: McpOauthState | undefined,
): ConnectedDetail | null {
  if (state === "connected") return { kind: "signedIn" };
  if (state && state !== "disconnected") return null;
  if (server.headerNames.length === 0 && server.envNames.length === 0) return null;
  return { kind: "keySaved" };
}

function passwordManagerItems(sources: ConnectedSources): ConnectedItem[] {
  return (sources.passwordManagers ?? [])
    .filter((manager) => manager.detected && manager.enabled)
    .map((manager) => ({
      key: `password-manager-${manager.id}`,
      group: "passwordManagers",
      name: PASSWORD_MANAGER_NAMES[manager.id],
      detail: { kind: manager.unlocked ? "unlocked" : "locked" },
    }));
}

function signInItems(sources: ConnectedSources): ConnectedItem[] {
  return (sources.signIns ?? []).map((login) => ({
    key: `sign-in-${login.origin}`,
    group: "signIns",
    name: new URL(login.origin).host,
    detail: { kind: "username", username: login.username },
  }));
}

function chatItems(
  sources: ConnectedSources,
  platformName: (platform: string) => string,
): ConnectedItem[] {
  const slack: ConnectedItem[] = (sources.slack ?? [])
    .filter((connection) => connection.enabled)
    .map((connection) => ({
      key: `slack-${connection.connectionId}`,
      group: "chatApps",
      name: `Slack · ${connection.teamId}`,
      detail: { kind: "slack", channels: connection.channels.length },
    }));
  const chats: ConnectedItem[] = (sources.chatApps ?? [])
    .filter((connection) => connection.state === "online")
    .map((connection) => ({
      key: `chat-${connection.connectionId}`,
      group: "chatApps",
      name: platformName(connection.platform),
      detail: { kind: "online" },
    }));
  return [...slack, ...chats];
}

function peerItems(sources: ConnectedSources): ConnectedItem[] {
  if (!sources.a2a?.enabled) return [];
  return sources.a2a.peers.map((peer) => ({
    key: `peer-${peer.peerId}`,
    group: "peers",
    name: peer.name,
    detail: { kind: "peer" },
  }));
}

function toolItems(sources: ConnectedSources): ConnectedItem[] {
  return (sources.tools?.servers ?? []).flatMap((server) => {
    if (server.name.startsWith(APP_SERVER_PREFIX)) return [];
    const detail = toolDetail(server, sources.tools?.oauth[server.name]);
    if (!detail) return [];
    return [{ key: `tool-${server.name}`, group: "tools" as const, name: server.name, detail }];
  });
}

/**
 * What the host reports as set up: an enabled password manager (locked or not), a saved sign-in, an
 * enabled Slack connection, an online chat app, a peer while A2A is on, and a tool that is signed
 * in or holds a key. A detected tool or a switch that is on is not a connection.
 */
export function connectedItems(
  sources: ConnectedSources,
  platformName: (platform: string) => string,
): ConnectedItem[] {
  return [
    ...passwordManagerItems(sources),
    ...signInItems(sources),
    ...chatItems(sources, platformName),
    ...peerItems(sources),
    ...toolItems(sources),
  ];
}

export function filterConnectedItems(
  items: readonly ConnectedItem[],
  query: string,
): ConnectedItem[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return [...items];
  return items.filter((item) => {
    const username = item.detail.kind === "username" ? item.detail.username : "";
    return `${item.name} ${username}`.toLocaleLowerCase().includes(needle);
  });
}
