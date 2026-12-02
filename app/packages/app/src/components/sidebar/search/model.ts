import {
  compareMatchScores,
  type MatchScore,
  scoreTextFields,
} from "@getpaseo/protocol/search/text-match";
import type { LucideIcon } from "lucide-react-native";

/** Result groups, in the order the sidebar renders them. */
export const SIDEBAR_SEARCH_GROUP_ORDER = [
  "goTo",
  "projects",
  "chats",
  "settings",
  "computers",
] as const;

export type SidebarSearchGroupId = (typeof SIDEBAR_SEARCH_GROUP_ORDER)[number];

export type SidebarSearchGlyph = "text" | "code";

/**
 * One row the sidebar search can offer. `title` and `subtitle` are what the
 * user reads, so a match there always outranks a match through `keywords`
 * (hidden synonyms like a project's on-disk path). `run` is attached by the
 * destination builder because navigation needs the router, not because the
 * ranking cares.
 */
export interface SidebarSearchRow {
  id: string;
  group: SidebarSearchGroupId;
  title: string;
  subtitle?: string;
  keywords?: readonly string[];
  icon: LucideIcon;
  /** A glyph replaces the icon for typography/code rows, matching Settings search. */
  glyph?: SidebarSearchGlyph;
  testID?: string;
  run(): void;
}

interface ScoredSidebarSearchRow {
  row: SidebarSearchRow;
  index: number;
  fieldRank: number;
  match: MatchScore;
}

/** Every query token matched something the user can read on the row. */
const VISIBLE_FIELD_RANK = 0;
/** At least one token only matched a hidden keyword. */
const KEYWORD_FIELD_RANK = 1;

function scoreRow(row: SidebarSearchRow, query: string): ScoredSidebarSearchRow | null {
  const visibleFields = [row.title, row.subtitle ?? ""];
  const visible = scoreTextFields(query, visibleFields);
  if (visible) {
    return { row, index: -1, fieldRank: VISIBLE_FIELD_RANK, match: visible };
  }
  if (!row.keywords?.length) return null;
  const hidden = scoreTextFields(query, [...visibleFields, ...row.keywords]);
  return hidden ? { row, index: -1, fieldRank: KEYWORD_FIELD_RANK, match: hidden } : null;
}

/**
 * Filter and rank rows for a query. Ranking is by visible-vs-keyword match
 * first, then match quality, so a project named "Harbor" always beats a row
 * that merely lists "harbor" as a hidden keyword. Ties keep the caller's own
 * order: projects come out in sidebar order, Settings destinations in display
 * order.
 *
 * A blank query matches nothing: the sidebar shows its ordinary navigation and
 * list instead of every destination.
 */
export function rankSidebarSearchRows(
  rows: readonly SidebarSearchRow[],
  query: string,
): SidebarSearchRow[] {
  if (!query.trim()) return [];
  const scored: ScoredSidebarSearchRow[] = [];
  for (const [index, row] of rows.entries()) {
    const scoredRow = scoreRow(row, query);
    if (scoredRow) scored.push({ ...scoredRow, index });
  }
  scored.sort(
    (left, right) =>
      left.fieldRank - right.fieldRank ||
      compareMatchScores(left.match, right.match) ||
      left.index - right.index,
  );
  return scored.map((entry) => entry.row);
}

export interface SidebarSearchGroup {
  id: SidebarSearchGroupId;
  rows: SidebarSearchRow[];
}

/** Split ranked rows into their display groups, dropping empty groups. */
export function groupSidebarSearchRows(rows: readonly SidebarSearchRow[]): SidebarSearchGroup[] {
  const groups: SidebarSearchGroup[] = [];
  for (const id of SIDEBAR_SEARCH_GROUP_ORDER) {
    const groupRows = rows.filter((row) => row.group === id);
    if (groupRows.length > 0) groups.push({ id, rows: groupRows });
  }
  return groups;
}
