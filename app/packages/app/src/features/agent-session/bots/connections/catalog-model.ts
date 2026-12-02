import {
  CONNECTION_CATALOG,
  CONNECTION_CATEGORIES,
  type ConnectionCatalogEntry,
  type ConnectionCategoryId,
} from "./catalog";

export interface CatalogRegisteredServer {
  name: string;
  enabled: boolean;
}

export type CatalogEntryStatus = "registered" | "disabled" | "not-set-up";

export interface CatalogRow {
  entry: ConnectionCatalogEntry;
  status: CatalogEntryStatus;
  /** The registered server that matched, shown only for registered/disabled rows. */
  serverName: string | null;
}

export interface CatalogGroup {
  id: ConnectionCategoryId;
  label: string;
  rows: CatalogRow[];
}

function tokens(name: string): string[] {
  return name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function matches(entry: ConnectionCatalogEntry, serverName: string): boolean {
  const lower = serverName.toLowerCase();
  const parts = tokens(serverName);
  const joined = parts.join("-");
  return entry.aliases.some((alias) =>
    alias.length <= 2
      ? parts.includes(alias) // avoid "x" matching inside unrelated words
      : joined === alias || joined.includes(alias) || lower.includes(alias),
  );
}

/** Status comes only from the host's registered servers; an unknown snapshot is "not set up". */
export function resolveCatalogRow(
  entry: ConnectionCatalogEntry,
  servers: readonly CatalogRegisteredServer[],
): CatalogRow {
  const hit = servers.find((server) => matches(entry, server.name));
  if (!hit) return { entry, status: "not-set-up", serverName: null };
  return { entry, status: hit.enabled ? "registered" : "disabled", serverName: hit.name };
}

export function buildCatalogGroups(
  servers: readonly CatalogRegisteredServer[],
  query: string,
): CatalogGroup[] {
  const needle = query.trim().toLowerCase();
  const groups: CatalogGroup[] = [];
  for (const category of CONNECTION_CATEGORIES) {
    const rows = CONNECTION_CATALOG.filter((entry) => entry.category === category.id)
      .filter(
        (entry) =>
          !needle ||
          entry.name.toLowerCase().includes(needle) ||
          entry.aliases.some((alias) => alias.includes(needle)) ||
          category.label.toLowerCase().includes(needle),
      )
      .map((entry) => resolveCatalogRow(entry, servers));
    if (rows.length) groups.push({ id: category.id, label: category.label, rows });
  }
  return groups;
}
