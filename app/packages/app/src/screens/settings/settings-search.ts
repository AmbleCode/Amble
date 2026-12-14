export interface SettingsSearchSection {
  id: string;
  label: string;
  anchor?: string;
}

export interface SettingsSearchHost {
  serverId: string;
  label: string;
}

/** Leading glyph token for a result row. Absent falls back to the destination's icon. */
export type SettingsSearchResultIcon = "text" | "code";

export interface SettingsSearchResult {
  kind: "app" | "host-section" | "host";
  id: string;
  label: string;
  serverId?: string;
  /** The row or description that matched when the section label did not. */
  matchText?: string;
  /** Explicit control/group anchor for the matched row, when the section has one. */
  anchor?: string;
  /** Breadcrumb path shown beneath the row, e.g. "This device > Appearance > Typography". */
  path?: string;
  /** Leading glyph token for the row; absent falls back to the destination's own icon. */
  icon?: SettingsSearchResultIcon;
}

export interface SettingsSearchIndex {
  /** Search-only rows whose synonyms reveal a named control in an existing owner. */
  targets?: readonly (SettingsSearchResult & { aliases?: readonly string[] })[];
  appSections: readonly SettingsSearchSection[];
  hostSections: readonly SettingsSearchSection[];
  hosts: readonly SettingsSearchHost[];
  /** Host the host sections scope to. Null hides host-section results. */
  hostServerId?: string | null;
  /**
   * Searchable row and description copy keyed by section id. Supplements the
   * section label so "font" finds Appearance and "scrollback" finds Editor.
   */
  hostRowTextBySection?: Readonly<Record<string, readonly string[]>>;
  hostRowAnchorBySection?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  rowTextBySection?: Readonly<Record<string, readonly string[]>>;
  /**
   * Explicit anchor testID for a matched row, keyed by section id then by the
   * rendered row text. Used to reveal the actual control instead of a section top.
   */
  rowAnchorBySection?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** Scope root label for app results, e.g. "This device". */
  appScopeLabel?: string;
  /** Scope root label for computer results, e.g. "Computers". */
  hostScopeLabel?: string;
  /**
   * Trailing breadcrumb crumb for a matched row, keyed by section id then by the
   * rendered row text (e.g. "Typography"). Composed into the result path.
   */
  rowPathBySection?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** Leading glyph token for a matched row, keyed by section id then rendered row text. */
  rowIconBySection?: Readonly<Record<string, Readonly<Record<string, SettingsSearchResultIcon>>>>;
}

/**
 * Compose a breadcrumb path beneath the result. The scope root is the anchor: a
 * caller that supplies no scope label gets no path, while optional trailing
 * crumbs (a matched row's group) are dropped when absent.
 */
function composePath(
  scopeLabel: string | undefined,
  segments: readonly (string | undefined)[],
): string | undefined {
  if (!scopeLabel) return undefined;
  return [scopeLabel, ...segments]
    .filter((segment): segment is string => Boolean(segment))
    .join(" > ");
}

function matchesTerms(terms: readonly string[], text: string): boolean {
  const haystack = text.toLowerCase();
  return terms.every((term) => haystack.includes(term));
}

function firstMatchingText(
  terms: readonly string[],
  texts: readonly string[] | undefined,
): string | undefined {
  if (!texts) return undefined;
  return texts.find((text) => matchesTerms(terms, text));
}

function appSectionResults(
  index: SettingsSearchIndex,
  terms: readonly string[],
): SettingsSearchResult[] {
  const results: SettingsSearchResult[] = [];
  for (const section of index.appSections) {
    if (matchesTerms(terms, section.label)) {
      results.push({
        kind: "app",
        id: section.id,
        label: section.label,
        path: composePath(index.appScopeLabel, [section.label]),
      });
      continue;
    }
    const matchText = firstMatchingText(terms, index.rowTextBySection?.[section.id]);
    if (!matchText) continue;
    results.push({
      kind: "app",
      id: section.id,
      label: section.label,
      matchText,
      anchor: index.rowAnchorBySection?.[section.id]?.[matchText],
      path: composePath(index.appScopeLabel, [
        section.label,
        index.rowPathBySection?.[section.id]?.[matchText],
      ]),
      icon: index.rowIconBySection?.[section.id]?.[matchText],
    });
  }
  return results;
}

function hostSectionResults(
  index: SettingsSearchIndex,
  terms: readonly string[],
): SettingsSearchResult[] {
  const serverId = index.hostServerId;
  if (!serverId) return [];
  const scopedHostLabel = index.hosts.find((candidate) => candidate.serverId === serverId)?.label;
  const results: SettingsSearchResult[] = [];
  for (const section of index.hostSections) {
    if (matchesTerms(terms, section.label)) {
      results.push({
        kind: "host-section",
        id: section.id,
        label: section.label,
        ...(section.anchor ? { anchor: section.anchor } : {}),
        serverId,
        path: composePath(index.hostScopeLabel, [scopedHostLabel, section.label]),
      });
      continue;
    }
    const matchText = firstMatchingText(
      terms,
      (index.hostRowTextBySection ?? index.rowTextBySection)?.[section.id],
    );
    if (!matchText) continue;
    results.push({
      kind: "host-section",
      id: section.id,
      label: section.label,
      serverId,
      matchText,
      anchor: (index.hostRowAnchorBySection ?? index.rowAnchorBySection)?.[section.id]?.[matchText],
      path: composePath(index.hostScopeLabel, [
        scopedHostLabel,
        section.label,
        index.rowPathBySection?.[section.id]?.[matchText],
      ]),
      icon: index.rowIconBySection?.[section.id]?.[matchText],
    });
  }
  return results;
}

function hostResults(index: SettingsSearchIndex, terms: readonly string[]): SettingsSearchResult[] {
  const results: SettingsSearchResult[] = [];
  for (const host of index.hosts) {
    if (!matchesTerms(terms, host.label)) continue;
    results.push({
      kind: "host",
      id: host.serverId,
      label: host.label,
      serverId: host.serverId,
      path: composePath(index.hostScopeLabel, [host.label]),
    });
  }
  return results;
}

/**
 * Match Settings destinations by display label and row copy. Every
 * whitespace-separated term must appear in the same string, so "agent model"
 * matches "Agents & models". A label match wins over a row match. Returns an
 * empty list for a blank query. Pure: no React, no persistence, no host I/O.
 */
export function searchSettings(index: SettingsSearchIndex, query: string): SettingsSearchResult[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [];
  const sectionResults = [...appSectionResults(index, terms), ...hostSectionResults(index, terms)];
  return [
    ...sectionResults,
    ...hostResults(index, terms),
    ...(index.targets ?? [])
      .filter(
        (target) =>
          (target.kind !== "host-section" || target.serverId === index.hostServerId) &&
          [target.matchText ?? target.label, ...(target.aliases ?? [])].some((text) =>
            matchesTerms(terms, text),
          ),
      )
      .filter(
        (target) =>
          !sectionResults.some(
            (result) => result.id === target.id && result.matchText === target.matchText,
          ),
      )
      .map(({ aliases: _aliases, ...result }) => result),
  ];
}
