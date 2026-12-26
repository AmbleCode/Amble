// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Modified by Amble: composer window choice; retains but ignores retired reset-display fields.
import { z } from "zod";
import { displayPercent, resolveUsageSnapshot } from "./model";
import type { UsageReportEntry } from "./types";

/** Whether percentages read as the share used or the share left. */
export type UsageDisplayAs = "used" | "remaining";

/**
 * A window the user pinned to the sidebar Usage item. Pins saved before per-account selection have
 * no `reportId` and still match every account of the source.
 */
export interface UsageWindowPin {
  sourceId: string;
  reportId?: string;
  windowId: string;
}

/** A balance the user pinned to the sidebar Usage item. */
export interface UsageBalancePin {
  sourceId: string;
  reportId?: string;
  balanceId: string;
}

/**
 * What the user pinned to the sidebar Usage item: one account's row, or every account of the source
 * without a `reportId`. A window and a balance can share an id, so the field name says which.
 */
export type UsagePin = UsageWindowPin | UsageBalancePin;

/** Device-local. `pins` is in selection order. */
export interface UsagePreferences {
  displayAs: UsageDisplayAs;
  /** Composer window per source; absent sources retain the weekly default. */
  composerWindows?: Record<string, string>;
  /** Retired reset-display choices: kept when present so they survive saves, never read. */
  sidebarResetDisplay?: string;
  sidebarBelowBar?: string;
  /** null follows source defaults; an array is the user's selection, including none. */
  pins: UsagePin[] | null;
  /** The host the user picked to show usage for; null until they pick one. */
  serverId: string | null;
  /** Report IDs the user arranged, in their order. Shared by every host. */
  cardOrder: string[];
  /** Explicit per-report visibility overrides; absent IDs follow the host's `defaultEnabled` hint. */
  cardVisibility: Record<string, boolean>;
}

export const DEFAULT_USAGE_PREFERENCES: UsagePreferences = {
  displayAs: "used",
  pins: null,
  serverId: null,
  cardOrder: [],
  cardVisibility: {},
};

const pinsSchema = z.array(
  z.union([
    z.object({ sourceId: z.string(), reportId: z.string().optional(), windowId: z.string() }),
    z.object({ sourceId: z.string(), reportId: z.string().optional(), balanceId: z.string() }),
  ]),
);
const reportIdsSchema = z.array(z.string()).optional().catch(undefined);
const cardVisibilitySchema = z.record(z.string(), z.boolean()).optional().catch(undefined);

export const UsagePreferencesSchema = z
  .object({
    displayAs: z.enum(["used", "remaining"]).catch("used"),
    composerWindows: z.record(z.string(), z.string().min(1)).optional().catch(undefined),
    sidebarResetDisplay: z.string().optional().catch(undefined),
    sidebarBelowBar: z.string().optional().catch(undefined),
    pins: pinsSchema.nullable().optional().catch(null),
    // COMPAT(usagePinSelection): added in v0.11, remove after 2027-04-02.
    // Old [] meant defaults. Read it only when the new selection is absent.
    pinned: pinsSchema.optional().catch([]),
    serverId: z.string().nullable().catch(null),
    cardOrder: reportIdsSchema,
    cardVisibility: cardVisibilitySchema,
    // COMPAT(usageCardsOff): replaced by cardVisibility in v0.18, remove after 2027-05-22.
    cardsOff: reportIdsSchema,
  })
  .transform(
    ({
      displayAs,
      composerWindows,
      sidebarResetDisplay,
      sidebarBelowBar,
      pins,
      pinned,
      serverId,
      cardOrder,
      cardVisibility,
      cardsOff,
    }): UsagePreferences => {
      const legacyPins = pinned && pinned.length > 0 ? pinned : null;
      const legacyVisibility =
        cardsOff && cardsOff.length > 0
          ? Object.fromEntries(cardsOff.map((id) => [id, false] as const))
          : {};
      return {
        displayAs,
        ...(composerWindows ? { composerWindows } : {}),
        ...(sidebarResetDisplay ? { sidebarResetDisplay } : {}),
        ...(sidebarBelowBar ? { sidebarBelowBar } : {}),
        pins: pins === undefined ? legacyPins : pins,
        serverId,
        cardOrder: cardOrder ?? [],
        cardVisibility: cardVisibility ?? legacyVisibility,
      };
    },
  )
  .catch(DEFAULT_USAGE_PREFERENCES);

function isWindowPin(pin: UsagePin): pin is UsageWindowPin {
  return "windowId" in pin;
}

/** Whether two pins select the same window or balance of a source, whichever account. */
function sameTarget(a: UsagePin, b: UsagePin): boolean {
  if (a.sourceId !== b.sourceId) return false;
  if (isWindowPin(a)) return isWindowPin(b) && a.windowId === b.windowId;
  return !isWindowPin(b) && a.balanceId === b.balanceId;
}

export function sameUsagePin(a: UsagePin, b: UsagePin): boolean {
  return sameTarget(a, b) && (a.reportId ?? null) === (b.reportId ?? null);
}

/** Whether a stored pin selects the requested row. A source-wide pin matches every account. */
function pinCovers(stored: UsagePin, requested: UsagePin): boolean {
  if (!sameTarget(stored, requested)) return false;
  if (stored.reportId === undefined || requested.reportId === undefined) return true;
  return stored.reportId === requested.reportId;
}

/** Whether a pin selects this report's rows: specific pins match one account, others all. */
export function pinMatchesReport(
  pin: UsagePin,
  report: Pick<UsageReportEntry, "id" | "sourceId">,
): boolean {
  if (pin.sourceId !== report.sourceId) return false;
  return pin.reportId === undefined || pin.reportId === report.id;
}

function reportHasPinned(entry: UsageReportEntry, pin: UsagePin): boolean {
  const snapshot = resolveUsageSnapshot(entry);
  if (!snapshot) return false;
  if (isWindowPin(pin)) return snapshot.report.windows.some((window) => window.id === pin.windowId);
  return (snapshot.report.balances ?? []).some((balance) => balance.id === pin.balanceId);
}

/** The only owner of default and customized pin selection, shared by every usage surface. */
export function effectiveUsagePins(
  preferences: UsagePreferences,
  reports: readonly UsageReportEntry[],
): UsagePin[] {
  if (preferences.pins !== null) return preferences.pins;
  const pins: UsagePin[] = [];
  for (const entry of reports) {
    const snapshot = resolveUsageSnapshot(entry);
    if (!snapshot) continue;
    const withPercent = snapshot.report.windows.filter(
      (window) => displayPercent(window, preferences.displayAs) !== null,
    );
    const marked = withPercent.filter((window) => window.summary);
    for (const window of marked.length > 0 ? marked : withPercent.slice(0, 1)) {
      const pin = { sourceId: entry.sourceId, reportId: entry.id, windowId: window.id };
      if (!pins.some((existing) => sameUsagePin(existing, pin))) pins.push(pin);
    }
  }
  return pins;
}

export function isUsagePinned(
  preferences: UsagePreferences,
  pin: UsagePin,
  reports: readonly UsageReportEntry[],
): boolean {
  return effectiveUsagePins(preferences, reports).some((pinned) => pinCovers(pinned, pin));
}

/**
 * The first edit snapshots the displayed defaults before toggling one window. A specific pin only
 * changes its own account. If a legacy source-wide pin covered the row, the source's other accounts
 * keep that window explicitly so only the pressed row changes.
 */
export function toggleUsagePin({
  preferences,
  pin,
  reports,
}: {
  preferences: UsagePreferences;
  pin: UsagePin;
  reports: readonly UsageReportEntry[];
}): UsagePreferences {
  const selected = effectiveUsagePins(preferences, reports);
  if (!selected.some((existing) => pinCovers(existing, pin))) {
    return { ...preferences, pins: [...selected, pin] };
  }
  const pins: UsagePin[] = [];
  const addPin = (next: UsagePin) => {
    if (!pins.some((existing) => sameUsagePin(existing, next))) pins.push(next);
  };
  for (const existing of selected) {
    if (!pinCovers(existing, pin)) {
      addPin(existing);
      continue;
    }
    if (pin.reportId === undefined || existing.reportId !== undefined) continue;
    // A source-wide pin covered the row: keep it on the source's other accounts.
    for (const entry of reports) {
      if (entry.id === pin.reportId || entry.sourceId !== existing.sourceId) continue;
      if (reportHasPinned(entry, existing)) addPin({ ...existing, reportId: entry.id });
    }
  }
  return { ...preferences, pins };
}

export function setUsageDisplayAs(
  preferences: UsagePreferences,
  displayAs: UsageDisplayAs,
): UsagePreferences {
  return { ...preferences, displayAs };
}

export function setUsageHost(preferences: UsagePreferences, serverId: string): UsagePreferences {
  return { ...preferences, serverId };
}

/** Reports the user has not arranged: by provider, then account, then ID. */
function compareByDefaultOrder(a: UsageReportEntry, b: UsageReportEntry): number {
  return (
    a.sourceLabel.localeCompare(b.sourceLabel) ||
    (a.account.label ?? "").localeCompare(b.account.label ?? "") ||
    a.id.localeCompare(b.id)
  );
}

/**
 * Reports in the order their cards show: the ones the user arranged first, in their order, then
 * the rest in the default order. Arrival order never matters, so a report that streams in late or
 * appears for a new login lands in its own slot.
 */
export function arrangeUsageReports(
  reports: readonly UsageReportEntry[],
  preferences: UsagePreferences,
): UsageReportEntry[] {
  const rank = new Map(preferences.cardOrder.map((id, index) => [id, index]));
  return [...reports].sort((a, b) => {
    const rankA = rank.get(a.id);
    const rankB = rank.get(b.id);
    if (rankA !== undefined && rankB !== undefined) return rankA - rankB;
    if (rankA !== undefined) return -1;
    if (rankB !== undefined) return 1;
    return compareByDefaultOrder(a, b);
  });
}

/** Reports whose cards are on, in card order: what the sidebar summary reads. */
export function usageReportsOn(
  reports: readonly UsageReportEntry[],
  preferences: UsagePreferences,
): UsageReportEntry[] {
  return arrangeUsageReports(reports, preferences).filter((entry) =>
    isUsageCardOn(preferences, entry),
  );
}

/** A drop as the list reports it: the card the user moved and the shown cards' order after it. */
export interface UsageCardDrop {
  moved: string;
  after: readonly string[];
}

/**
 * The order after the user drops a card. Only the moved card changes place: it goes just before
 * its new successor among the shown cards, or just after its new predecessor when it lands last.
 * Shown cards not yet arranged are added at the end, in their shown order. Other arranged cards
 * keep their places relative to each other. The order is shared by every host, so a drop that
 * arranges a card another host also shows ranks it ahead of that host's unarranged cards.
 */
export function arrangeUsageCards(
  preferences: UsagePreferences,
  { moved, after }: UsageCardDrop,
): UsagePreferences {
  const arranged = new Set([...preferences.cardOrder, moved]);
  const rest = [
    ...preferences.cardOrder.filter((id) => id !== moved),
    ...after.filter((id) => !arranged.has(id)),
  ];
  const index = after.indexOf(moved);
  const successor = after[index + 1];
  const at = successor === undefined ? rest.indexOf(after[index - 1]) + 1 : rest.indexOf(successor);
  rest.splice(at, 0, moved);
  return { ...preferences, cardOrder: rest };
}

/** A drop that carries several cards at once, such as a provider with all its accounts. */
export interface UsageCardsDrop {
  moved: readonly string[];
  after: readonly string[];
}

/** Places each moved card, last first, so every successor is already where it belongs. */
export function arrangeUsageCardGroup(
  preferences: UsagePreferences,
  { moved, after }: UsageCardsDrop,
): UsagePreferences {
  return moved.reduceRight(
    (next, id) => arrangeUsageCards(next, { moved: id, after }),
    preferences,
  );
}

/** Whether a report card is shown, honoring an explicit user override before the host's default hint. */
export function isUsageCardOn(
  preferences: UsagePreferences,
  entry: Pick<UsageReportEntry, "id" | "defaultEnabled">,
): boolean {
  const explicit = preferences.cardVisibility[entry.id];
  if (explicit !== undefined) return explicit;
  return entry.defaultEnabled !== false;
}

export function setUsageCardOn(
  preferences: UsagePreferences,
  reportId: string,
  on: boolean,
): UsagePreferences {
  return {
    ...preferences,
    cardVisibility: { ...preferences.cardVisibility, [reportId]: on },
  };
}
