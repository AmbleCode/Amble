import type { IntegrationConnectionProvider } from "@getpaseo/protocol/messages";
import type {
  ServiceConnectionCategory,
  ServiceConnectionStatus,
  ServiceConnectionSummary,
} from "@getpaseo/protocol/messages";
import { connectedApplicationSearchText } from "./providers";

/** The card grid either leads with what is already installed or shows everything. */
export const CONNECTION_VIEWS = ["connected", "all"] as const;
export type ConnectionView = (typeof CONNECTION_VIEWS)[number];

/** Installed means the host reports an active authorization for this service. */
export function isInstalledConnection(connection: ServiceConnectionSummary): boolean {
  return connection.status === "connected";
}

export function countInstalledConnections(
  connections: readonly ServiceConnectionSummary[],
): number {
  return connections.filter(isInstalledConnection).length;
}

export function filterServiceConnectionsByView(
  connections: readonly ServiceConnectionSummary[],
  view: ConnectionView,
): ServiceConnectionSummary[] {
  if (view === "all") return [...connections];
  return connections.filter(isInstalledConnection);
}

/** Presentation order for the categories the host reports. */
export const SERVICE_CONNECTION_CATEGORY_ORDER = [
  "email",
  "calendar",
  "files",
  "messaging",
  "projects",
] as const satisfies readonly ServiceConnectionCategory[];

/** The list gets a search field once it is longer than a short scan. */
export const SERVICE_CONNECTION_SEARCH_THRESHOLD = 8;

/** Status order inside a category: the services already in use come first. */
const STATUS_RANK: Record<ServiceConnectionStatus, number> = {
  connected: 0,
  needs_reauth: 1,
  not_connected: 2,
  unavailable: 3,
};

export interface ServiceConnectionGroup {
  category: ServiceConnectionCategory;
  connections: ServiceConnectionSummary[];
}

export function compareServiceConnections(
  left: ServiceConnectionSummary,
  right: ServiceConnectionSummary,
): number {
  const byStatus = STATUS_RANK[left.status] - STATUS_RANK[right.status];
  if (byStatus !== 0) return byStatus;
  if (left.displayName !== right.displayName) {
    return left.displayName < right.displayName ? -1 : 1;
  }
  if (left.providerId !== right.providerId) {
    return left.providerId < right.providerId ? -1 : 1;
  }
  return 0;
}

/**
 * Group the services the host advertised. Empty categories are omitted, a
 * category with a connected service leads, and connected services lead their
 * category. The five category slots themselves are fixed by the protocol.
 */
export function groupServiceConnections(
  connections: readonly ServiceConnectionSummary[],
): ServiceConnectionGroup[] {
  const byCategory = new Map<ServiceConnectionCategory, ServiceConnectionSummary[]>();
  for (const category of SERVICE_CONNECTION_CATEGORY_ORDER) {
    byCategory.set(category, []);
  }
  for (const connection of connections) {
    byCategory.get(connection.category)?.push(connection);
  }
  const groups = SERVICE_CONNECTION_CATEGORY_ORDER.flatMap((category, index) => {
    const entries = byCategory.get(category) ?? [];
    if (entries.length === 0) return [];
    return [
      {
        category,
        index,
        connections: [...entries].sort(compareServiceConnections),
      },
    ];
  });
  groups.sort((left, right) => {
    const leftConnected = left.connections.some((entry) => entry.status === "connected");
    const rightConnected = right.connections.some((entry) => entry.status === "connected");
    if (leftConnected !== rightConnected) return leftConnected ? -1 : 1;
    return left.index - right.index;
  });
  return groups.map(({ category, connections: entries }) => ({
    category,
    connections: entries,
  }));
}

/**
 * Provider-family words people type that are not part of every display name.
 * Search aliases do not add or hide services; the host's list is still the source.
 */
export function serviceConnectionSearchText(connection: ServiceConnectionSummary): string {
  return [
    connection.displayName,
    connection.providerId,
    connection.category,
    connection.accountLabel ?? "",
    connectedApplicationSearchText(connection.providerId),
  ]
    .join(" ")
    .toLocaleLowerCase();
}

export function filterServiceConnections(
  connections: readonly ServiceConnectionSummary[],
  query: string,
): ServiceConnectionSummary[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return [...connections];
  return connections.filter((connection) =>
    serviceConnectionSearchText(connection).includes(needle),
  );
}

export function showsServiceConnectionSearch(
  connections: readonly ServiceConnectionSummary[],
): boolean {
  return connections.length > SERVICE_CONNECTION_SEARCH_THRESHOLD;
}

const TOKEN_PROVIDERS: readonly IntegrationConnectionProvider[] = [
  "slack",
  "microsoft-teams",
  "discord",
  "linear",
  "github",
  "notion",
  "gitlab",
  "jira",
  "asana",
  "trello",
  "airtable",
  "sentry",
  "figma",
];

/**
 * Token readers keep their existing save/remove RPC and owner. A future token
 * service that is not in that protocol enum stays visible but cannot be removed
 * from this page.
 */
export function toIntegrationConnectionProvider(
  providerId: string,
): IntegrationConnectionProvider | null {
  return (TOKEN_PROVIDERS as readonly string[]).includes(providerId)
    ? (providerId as IntegrationConnectionProvider)
    : null;
}

/** True when the host can start this service's sign-in as it is, with nothing to type. */
export function serviceSignInIsOneClick(connection: ServiceConnectionSummary): boolean {
  return (
    connection.authKind === "oauth" &&
    (connection.status === "not_connected" || connection.status === "needs_reauth") &&
    connection.unavailableReason !== "oauth_not_configured"
  );
}

export type ServiceConnectionAction = "connect" | "reconnect" | "disconnect" | "unavailable";

export function serviceConnectionAction(
  connection: ServiceConnectionSummary,
): ServiceConnectionAction {
  switch (connection.status) {
    case "connected":
      return "disconnect";
    case "needs_reauth":
      return connection.unavailableReason === "oauth_not_configured" ? "unavailable" : "reconnect";
    case "not_connected":
      return "connect";
    case "unavailable":
      return "unavailable";
  }
}

/** The host has no OAuth client for this vendor, so Connect cannot start yet. */
export function needsOAuthClientSetup(connection: ServiceConnectionSummary): boolean {
  return (
    connection.authKind === "oauth" &&
    (connection.status === "unavailable" || connection.status === "needs_reauth") &&
    connection.unavailableReason === "oauth_not_configured"
  );
}

export type ServiceConnectionBadgeVariant = "success" | "warning" | "muted" | "error";

/** The chip names its state; colour only reinforces the label. */
export function serviceConnectionBadge(
  status: ServiceConnectionStatus,
  waiting: boolean,
): { labelKey: string; variant: ServiceConnectionBadgeVariant } {
  if (waiting) return { labelKey: "serviceConnections.status.waiting", variant: "warning" };
  switch (status) {
    case "connected":
      return { labelKey: "serviceConnections.status.connected", variant: "success" };
    case "needs_reauth":
      return { labelKey: "serviceConnections.status.needsReauth", variant: "warning" };
    case "not_connected":
      return { labelKey: "serviceConnections.status.notConnected", variant: "muted" };
    case "unavailable":
      return { labelKey: "serviceConnections.status.unavailable", variant: "error" };
  }
}

export function serviceConnectionUnavailableReasonKey(
  reason: ServiceConnectionSummary["unavailableReason"],
): string | null {
  switch (reason) {
    case "oauth_not_configured":
      return "serviceConnections.unavailableReasons.oauthNotConfigured";
    case "host_unsupported":
      return "serviceConnections.unavailableReasons.hostUnsupported";
    case "not_implemented":
      return "serviceConnections.unavailableReasons.notImplemented";
    default:
      return null;
  }
}
