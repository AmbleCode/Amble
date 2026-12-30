import { LYRE_ROUTING_PROVIDER_ID } from "@getpaseo/protocol/amble-routing";
import type { ModelBrowserView } from "@/components/model-browser-view";
import {
  directKeyGroupLabel,
  groupBrowserProviders,
  providerConnectionSource,
  providerFamily,
} from "@/features/connections/direct-provider-connections";
import { automaticKeySource } from "@/features/connections/direct-provider-connections";
import type {
  ProviderSelectorProvider,
  ProviderSelectorUsage,
} from "@/provider-selection/provider-selection";

/**
 * The rail and accordion list one entry per provider. Amble groups saved keys, accounts and
 * provider families into one entry, and those entries (with Amble Routing) open pages of their
 * own instead of a plain model list.
 */

const KEYS_PREFIX = "direct-key-source:";
const FAMILY_PREFIX = "provider-family:";

export function isPageEntryId(entryId: string): boolean {
  return (
    entryId.startsWith(KEYS_PREFIX) ||
    entryId.startsWith(FAMILY_PREFIX) ||
    entryId === LYRE_ROUTING_PROVIDER_ID
  );
}

export type EntryDetail =
  | { kind: "keys"; count: number }
  | { kind: "connections"; count: number }
  | { kind: "status"; text: string };

export interface PickerEntries {
  entries: ProviderSelectorProvider[];
  details: ReadonlyMap<string, EntryDetail>;
}

function presentEntry(
  row: ProviderSelectorProvider,
  notCheckedReason: string,
): ProviderSelectorProvider {
  if (row.id === LYRE_ROUTING_PROVIDER_ID) return row;
  // A group has no catalog of its own: one member's loading or failure is not the group's.
  if (isPageEntryId(row.id)) return { ...row, modelSelection: { kind: "models", rows: [] } };
  if (row.modelSelection.kind !== "error" || row.reportedState !== "unavailable") return row;
  return { ...row, modelSelection: { kind: "error", message: notCheckedReason } };
}

export function buildPickerEntries(
  providers: ProviderSelectorProvider[],
  notCheckedReason: string,
  usageText?: (usage: ProviderSelectorUsage | undefined) => string | null,
): PickerEntries {
  const grouped = groupBrowserProviders(providers);
  const details = new Map<string, EntryDetail>();
  const entries = grouped.rows.map((row) => {
    const connections = grouped.connectionCounts.get(row.id);
    const keys = grouped.keyCounts.get(row.id);
    // With several connections one entry's usage would describe only one of them; each
    // connection shows its own usage on the page instead.
    const several = (connections ?? 0) > 1 || (keys ?? 0) > 1;
    const usage = several ? null : usageText?.(row.usage);
    if (usage) {
      details.set(row.id, { kind: "status", text: usage });
    } else if (connections !== undefined) {
      details.set(row.id, { kind: "connections", count: connections });
    } else if (keys !== undefined) {
      details.set(row.id, { kind: "keys", count: keys });
    } else if (row.modelSelection.kind === "error" && row.reportedStatus) {
      details.set(row.id, { kind: "status", text: row.reportedStatus });
    }
    return presentEntry(row, notCheckedReason);
  });
  return { entries, details };
}

function sourceOf(
  providers: readonly ProviderSelectorProvider[],
  providerId: string,
): string | undefined {
  const provider = providers.find((entry) => entry.id === providerId);
  return provider ? providerConnectionSource(provider) : undefined;
}

function entryHoldsSource(entryId: string, source: string): boolean {
  if (entryId === `${KEYS_PREFIX}${source}`) return true;
  const family = providerFamily(source);
  return Boolean(family) && entryId === `${FAMILY_PREFIX}${family?.id}`;
}

/** Nothing to pick: no entries, or only Amble Routing and it cannot be used. */
export function hasNoUsableEntry(entries: readonly ProviderSelectorProvider[]): boolean {
  return entries.every(
    (entry) => entry.id === LYRE_ROUTING_PROVIDER_ID && entry.modelSelection.kind === "error",
  );
}

/** The entry that lists a provider: itself, its group, or the local group holding its models. */
export function findEntryId(
  entries: readonly ProviderSelectorProvider[],
  providers: readonly ProviderSelectorProvider[],
  providerId: string,
): string | null {
  if (entries.some((entry) => entry.id === providerId)) return providerId;
  const source = sourceOf(providers, providerId);
  const grouped = source ? entries.find((entry) => entryHoldsSource(entry.id, source)) : undefined;
  if (grouped) return grouped.id;
  const holder = entries.find(
    (entry) =>
      entry.modelSelection.kind === "models" &&
      entry.modelSelection.rows.some((row) => row.provider === providerId),
  );
  return holder?.id ?? null;
}

/** Whether the browser shows the entry's first page, one below it, or something else. */
export function resolvePageDepth(
  entryId: string,
  view: ModelBrowserView,
  providers: readonly ProviderSelectorProvider[],
): "root" | "nested" | "outside" {
  if (view.kind === "all") return "outside";
  if (view.kind === "family") {
    return entryId === `${FAMILY_PREFIX}${view.familyId}` ? "root" : "outside";
  }
  if (view.kind === "keys") {
    if (entryId === `${KEYS_PREFIX}${view.sourceId}`) return "root";
    return entryHoldsSource(entryId, view.sourceId) ? "nested" : "outside";
  }
  if (view.providerId === entryId) return "root";
  const source = sourceOf(providers, view.providerId);
  return source && entryHoldsSource(entryId, source) ? "nested" : "outside";
}

export interface PageDestination {
  id: string;
  label: string;
}

/** One step up from a nested page: a connection returns to its key list, a key list to the entry. */
export function resolveParentPage(
  entry: PageDestination,
  view: ModelBrowserView,
  providers: readonly ProviderSelectorProvider[],
): PageDestination {
  if (view.kind !== "provider") return entry;
  const source = sourceOf(providers, view.providerId);
  if (!source) return entry;
  const siblings = providers.filter((item) => providerConnectionSource(item) === source);
  if (siblings.length < 2 && !entry.id.startsWith(FAMILY_PREFIX)) return entry;
  return {
    id: `${KEYS_PREFIX}${source}`,
    label:
      providers.find((item) => item.id === source)?.label.replace(/ CLI$/, "") ??
      directKeyGroupLabel(source),
  };
}

/** The connections a group's first page lists that match a search typed there. */
export function findConnectionMatches(
  entryId: string,
  providers: readonly ProviderSelectorProvider[],
  query: string,
): PageDestination[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [];
  if (entryId.startsWith(KEYS_PREFIX)) {
    const source = entryId.slice(KEYS_PREFIX.length);
    return providers
      .filter(
        (item) =>
          !automaticKeySource(item.id) &&
          providerConnectionSource(item) === source &&
          item.label.toLowerCase().includes(normalized),
      )
      .map((item) => ({ id: item.id, label: item.label }));
  }
  if (!entryId.startsWith(FAMILY_PREFIX)) return [];
  const sources = new Set<string>();
  for (const item of providers) {
    const source = providerConnectionSource(item);
    if (source && entryHoldsSource(entryId, source)) sources.add(source);
  }
  return [...sources]
    .filter((source) =>
      `${directKeyGroupLabel(source)} ${source}`.toLowerCase().includes(normalized),
    )
    .map((source) => ({ id: `${KEYS_PREFIX}${source}`, label: directKeyGroupLabel(source) }));
}
