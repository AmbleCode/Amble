import type { ConnectorRow } from "@getpaseo/protocol/connectors";
import type {
  ServiceConnectionCategory,
  ServiceConnectionSummary,
} from "@getpaseo/protocol/messages";
import { filterConnectorRows } from "@/features/connections/connectors";
import {
  SERVICE_CONNECTION_CATEGORY_ORDER,
  filterServiceConnections,
  isInstalledConnection,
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

/** Which of an app's two surfaces a card opens first: the one that already has something. */
export function initialSurface(entry: ConnectionEntry): "agent" | "account" {
  if (!entry.agentApp) return "account";
  if (!entry.connection || entry.agentApp.account.state !== "not-connected") return "agent";
  const { status } = entry.connection;
  return status === "connected" || status === "needs_reauth" ? "account" : "agent";
}

/** App ids that earn a place in the Popular quick-start filter. */
export const POPULAR_CONNECTION_IDS: readonly string[] = [
  "gmail",
  "google-calendar",
  "google-drive",
  "slack",
  "github",
  "notion",
  "linear",
  "figma",
];

export function isPopularConnection(entry: ConnectionEntry): boolean {
  return POPULAR_CONNECTION_IDS.includes(entry.id);
}

/** The category group this entry belongs to, matching `groupConnectionEntries`. */
export function connectionEntryGroupKey(entry: ConnectionEntry): string {
  const own = entry.agentApp?.definition.category ?? "";
  const category = entry.connection?.category ?? SHARED_CATEGORIES[own] ?? null;
  return category ?? `app-${own.toLocaleLowerCase()}`;
}

/** A filter chip value: the whole directory, popular apps, or one category group. */
export const DIRECTORY_CHIP_ALL = "all" as const;
export const DIRECTORY_CHIP_POPULAR = "popular" as const;
export type DirectoryChip =
  | typeof DIRECTORY_CHIP_ALL
  | typeof DIRECTORY_CHIP_POPULAR
  | (string & {});

export interface DirectoryChipOption {
  key: string;
  labelKey?: string;
  title?: string;
}

/**
 * The filter chips shown under the toolbar: All, Popular when the catalogue has any popular
 * apps, then every category present in the current view, in the same order as the sections.
 */
export function directoryChips(
  entries: readonly ConnectionEntry[],
  view: ConnectionView,
): DirectoryChipOption[] {
  const inView = filterConnectionEntries(entries, view, "");
  const chips: DirectoryChipOption[] = [{ key: DIRECTORY_CHIP_ALL, labelKey: "chips.all" }];
  if (inView.some(isPopularConnection)) {
    chips.push({ key: DIRECTORY_CHIP_POPULAR, labelKey: "chips.popular" });
  }
  for (const group of groupConnectionEntries(inView)) {
    chips.push(
      group.category
        ? { key: group.key, labelKey: `categories.${group.category}` }
        : { key: group.key, title: group.title },
    );
  }
  return chips;
}

export function filterConnectionEntries(
  entries: readonly ConnectionEntry[],
  view: ConnectionView,
  query: string,
  chip: DirectoryChip = DIRECTORY_CHIP_ALL,
): ConnectionEntry[] {
  return entries.filter((entry) => {
    if (view === "connected" && !isInstalledEntry(entry)) return false;
    if (chip === DIRECTORY_CHIP_POPULAR && !isPopularConnection(entry)) return false;
    if (
      chip !== DIRECTORY_CHIP_ALL &&
      chip !== DIRECTORY_CHIP_POPULAR &&
      connectionEntryGroupKey(entry) !== chip
    )
      return false;
    if (!query.trim()) return true;
    return (
      (entry.connection !== null &&
        filterServiceConnections([entry.connection], query).length > 0) ||
      (entry.agentApp !== null && filterConnectorRows([entry.agentApp], query).length > 0)
    );
  });
}

/** Popular apps stay one section, ordered the way the rest of the directory ranks them. */
export function popularConnectionEntries(entries: readonly ConnectionEntry[]): ConnectionEntry[] {
  return groupConnectionEntries(entries.filter(isPopularConnection)).flatMap(
    (group) => group.entries,
  );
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
    const key = connectionEntryGroupKey(entry);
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
