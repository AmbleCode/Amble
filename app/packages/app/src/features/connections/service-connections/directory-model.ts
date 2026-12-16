import type { ConnectorRow } from "@getpaseo/protocol/connectors";
import type {
  ServiceConnectionCategory,
  ServiceConnectionSummary,
} from "@getpaseo/protocol/messages";
import { connectorSignInIsOneClick, filterConnectorRows } from "@/features/connections/connectors";
import {
  SERVICE_CONNECTION_CATEGORY_ORDER,
  filterServiceConnections,
  isInstalledConnection,
  serviceSignInIsOneClick,
  type ConnectionView,
} from "./model";

/**
 * One card per app. An app can have an account connection (the host's service catalogue), agent
 * tools (the app's own server, from the connector catalogue), or both.
 */
export interface ConnectionEntry {
  id: string;
  name: string;
  connection: ServiceConnectionSummary | null;
  agentApp: ConnectorRow | null;
}

export interface ConnectionEntryGroup {
  key: string;
  /** A known category with translated copy; null when `title` is the catalogue's own word. */
  category: ServiceConnectionCategory | null;
  title: string;
  entries: ConnectionEntry[];
}

/** Catalogue categories that already have a section on this page. */
const SHARED_CATEGORIES: Record<string, ServiceConnectionCategory> = {
  Code: "projects",
  Work: "projects",
  Communication: "messaging",
  Files: "files",
};

export function mergeConnectionEntries(
  connections: readonly ServiceConnectionSummary[],
  agentApps: readonly ConnectorRow[],
): ConnectionEntry[] {
  const apps = new Map(agentApps.map((row) => [row.definition.id, row]));
  const entries: ConnectionEntry[] = connections.map((connection) => {
    const agentApp = apps.get(connection.providerId) ?? null;
    apps.delete(connection.providerId);
    return { id: connection.providerId, name: connection.displayName, connection, agentApp };
  });
  for (const row of apps.values()) {
    entries.push({
      id: row.definition.id,
      name: row.definition.name,
      connection: null,
      agentApp: row,
    });
  }
  return entries;
}

export function isInstalledEntry(entry: ConnectionEntry): boolean {
  return (
    (entry.connection !== null && isInstalledConnection(entry.connection)) ||
    entry.agentApp?.account.state === "connected"
  );
}

/**
 * Which of an app's two surfaces a card opens first. The one that already has something wins.
 * With neither in use it is the one-click sign-in, the account's before the agent tools'; a form
 * opens first only when neither side has one.
 */
export function initialSurface(entry: ConnectionEntry): "agent" | "account" {
  if (!entry.agentApp) return "account";
  if (!entry.connection || entry.agentApp.account.state !== "not-connected") return "agent";
  const { status } = entry.connection;
  if (status === "connected" || status === "needs_reauth") return "account";
  return serviceSignInIsOneClick(entry.connection) ? "account" : "agent";
}

/** True when the app has any way to connect that needs nothing typed. */
export function entryHasOneClick(entry: ConnectionEntry): boolean {
  return (
    (entry.connection !== null && serviceSignInIsOneClick(entry.connection)) ||
    (entry.agentApp !== null && connectorSignInIsOneClick(entry.agentApp.definition))
  );
}

export function filterConnectionEntries(
  entries: readonly ConnectionEntry[],
  view: ConnectionView,
  query: string,
): ConnectionEntry[] {
  return entries.filter((entry) => {
    if (view === "connected" && !isInstalledEntry(entry)) return false;
    if (!query.trim()) return true;
    return (
      (entry.connection !== null &&
        filterServiceConnections([entry.connection], query).length > 0) ||
      (entry.agentApp !== null && filterConnectorRows([entry.agentApp], query).length > 0)
    );
  });
}

/** A connection the person has to act on: it exists, but its authorisation lapsed. */
export function needsAttention(entry: ConnectionEntry): boolean {
  return entry.connection?.status === "needs_reauth";
}

/** Needs attention first, then in use, then available, then unavailable. */
function rank(entry: ConnectionEntry): number {
  if (needsAttention(entry)) return 0;
  if (isInstalledEntry(entry)) return 1;
  const agentState = entry.agentApp?.account.state;
  if (agentState && agentState !== "not-connected") return 1;
  return !entry.agentApp && entry.connection?.status === "unavailable" ? 3 : 2;
}

function compareEntries(left: ConnectionEntry, right: ConnectionEntry): number {
  const byRank = rank(left) - rank(right);
  if (byRank !== 0) return byRank;
  if (left.name !== right.name) return left.name < right.name ? -1 : 1;
  if (left.id !== right.id) return left.id < right.id ? -1 : 1;
  return 0;
}

/**
 * The page's fixed categories first, then any other catalogue category by name. A category holding
 * a connection that needs re-authorising leads, then a category in use; empty categories are
 * omitted.
 */
export function groupConnectionEntries(
  entries: readonly ConnectionEntry[],
): ConnectionEntryGroup[] {
  const groups = new Map<string, ConnectionEntryGroup>();
  for (const entry of entries) {
    const own = entry.agentApp?.definition.category ?? "";
    const category = entry.connection?.category ?? SHARED_CATEGORIES[own] ?? null;
    const key = category ?? `app-${own.toLocaleLowerCase()}`;
    const group = groups.get(key) ?? { key, category, title: own, entries: [] };
    group.entries.push(entry);
    groups.set(key, group);
  }
  const position = (group: ConnectionEntryGroup) =>
    group.category
      ? SERVICE_CONNECTION_CATEGORY_ORDER.indexOf(group.category)
      : SERVICE_CONNECTION_CATEGORY_ORDER.length;
  return [...groups.values()]
    .map((group) => Object.assign(group, { entries: [...group.entries].sort(compareEntries) }))
    .sort((left, right) => {
      const leftAttention = left.entries.some(needsAttention);
      const rightAttention = right.entries.some(needsAttention);
      if (leftAttention !== rightAttention) return leftAttention ? -1 : 1;
      const leftUsed = left.entries.some(isInstalledEntry);
      const rightUsed = right.entries.some(isInstalledEntry);
      if (leftUsed !== rightUsed) return leftUsed ? -1 : 1;
      return position(left) - position(right) || left.title.localeCompare(right.title);
    });
}

/**
 * The apps most people connect first, in the order they are suggested.
 * COMPAT(connectorCatalogHints): used only when the host's catalogue publishes no
 * `featuredRank`. Remove after 2027-12-05.
 */
export const POPULAR_APP_IDS = [
  "gmail",
  "google-calendar",
  "google-drive",
  "slack",
  "github",
  "notion",
  "linear",
] as const;

/** How many suggestions the top row shows. */
export const POPULAR_APP_LIMIT = 6;

/**
 * The suggestion order. An older host publishes no ranks, so the app's own list is used as is.
 * A newer host's `featuredRank` comes first; the app's list then fills any slots left, because
 * the connector catalogue cannot rank an app that is only an account connection on this page.
 * An entry with an agent app has the connector's id (see `mergeConnectionEntries`), so a rank
 * always finds its entry.
 */
export function popularAppIds(entries: readonly ConnectionEntry[]): readonly string[] {
  const ranked = entries.flatMap((entry) => {
    const featuredRank = entry.agentApp?.definition.featuredRank;
    return featuredRank === undefined ? [] : [{ id: entry.id, featuredRank }];
  });
  if (ranked.length === 0) return POPULAR_APP_IDS;
  const order = ranked
    .sort((left, right) => left.featuredRank - right.featuredRank)
    .map((item) => item.id);
  return [...new Set([...order, ...POPULAR_APP_IDS])];
}

/**
 * Suggested apps for someone who has not chosen one: the popular ones the host lists that are
 * not connected yet, in the suggested order. An app with anything saved already has its own
 * place in the list and is not suggested again.
 */
export function popularEntries(entries: readonly ConnectionEntry[]): ConnectionEntry[] {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const suggested: ConnectionEntry[] = [];
  for (const id of popularAppIds(entries)) {
    const entry = byId.get(id);
    if (!entry || isInstalledEntry(entry)) continue;
    const agentState = entry.agentApp?.account.state;
    if (agentState && agentState !== "not-connected") continue;
    if (entry.connection && entry.connection.status !== "not_connected" && !entry.agentApp)
      continue;
    suggested.push(entry);
  }
  return suggested.slice(0, POPULAR_APP_LIMIT);
}

/** Catalogue-only apps a category shows before "Show all". */
export const CATEGORY_PREVIEW_SIZE = 6;

/**
 * A long category starts short: apps with an account connection or any agent-tool state are
 * always shown, then the first few others.
 */
export function previewConnectionEntries(entries: readonly ConnectionEntry[]): ConnectionEntry[] {
  let others = 0;
  return entries.filter((entry) => {
    if (entry.connection) return true;
    if (entry.agentApp && entry.agentApp.account.state !== "not-connected") return true;
    others += 1;
    return others <= CATEGORY_PREVIEW_SIZE;
  });
}
