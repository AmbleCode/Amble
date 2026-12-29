import equal from "fast-deep-equal/es6";
import type { BotExtras, BotPreset, BotVersion, Playbook } from "../model";
import { applyItems, flattenExtras, itemKind, itemOwner, understood } from "./items";

/** Two devices each keep the words an edit replaced; copies this close together are one. */
const SAME_EDIT_MS = 10 * 60_000;

export interface ReplacedItem {
  key: string;
  value: unknown;
}

export interface ExtrasRoundInput {
  extras: BotExtras;
  /** What this device and this computer last agreed on. */
  base: Readonly<Record<string, unknown>>;
  /** What the computer holds now. */
  remote: Readonly<Record<string, unknown>>;
  /** Whether this computer speaks for the Bot or project an item belongs to. */
  speaksFor(kind: "bot" | "project", id: string): boolean;
  serverId: string;
  /** Items another computer already keeps, so a preset is kept by one of them only. */
  heldElsewhere: ReadonlySet<string>;
  createId(): string;
}

export interface ExtrasRound {
  extras: BotExtras;
  /** What to send; `null` removes. */
  changes: Record<string, unknown>;
  /** What both sides hold once the changes are accepted. */
  base: Record<string, unknown>;
  /** The computer's words this device's newer edit replaced. */
  replaced: ReplacedItem[];
}

function inScope(input: ExtrasRoundInput, key: string, local: unknown): boolean {
  const kind = itemKind(key);
  if (kind === "pb" || kind === "ver" || kind === "mark")
    return input.speaksFor("bot", itemOwner(key));
  if (kind === "team-text" || kind === "team-color")
    return input.speaksFor("project", itemOwner(key));
  const known = input.remote[key] !== undefined || input.base[key] !== undefined;
  if (kind === "preset") return known || !input.heldElsewhere.has(key);
  const model = (local ?? input.remote[key]) as { serverId?: string } | undefined;
  return known || model?.serverId === input.serverId;
}

/** A playbook or preset changed on both sides is kept twice, so neither writing is lost. */
function keepBoth(key: string, theirs: unknown, id: string): [string, unknown] | null {
  const kind = itemKind(key);
  if (kind !== "pb" && kind !== "preset") return null;
  const row = theirs as Playbook | BotPreset;
  const copy = { ...row, id, name: `${row.name.slice(0, 75)} (2)` };
  return [kind === "pb" ? `pb/${itemOwner(key)}/${id}` : `preset/${id}`, copy];
}

/** `lost` is the computer's value when both sides edited and this device's stays in place. */
function chooseValue(
  mine: unknown,
  theirs: unknown,
  before: unknown,
): { value: unknown; lost?: unknown } {
  if (equal(mine, theirs) || equal(theirs, before)) return { value: mine };
  if (equal(mine, before)) return { value: theirs };
  // Both changed. An edit beats a removal.
  return mine === undefined ? { value: theirs } : { value: mine, lost: theirs };
}

function duplicateVersions(items: Map<string, unknown>): string[] {
  const dropped: string[] = [];
  const versions = [...items]
    .filter(([key]) => itemKind(key) === "ver")
    .map(([key, value]) => ({ key, owner: itemOwner(key), version: value as BotVersion }))
    .toSorted((a, b) => a.version.at - b.version.at);
  const kept: typeof versions = [];
  for (const row of versions) {
    const same = kept.some((other) => {
      const { at: otherAt, ...otherText } = other.version;
      const { at, ...text } = row.version;
      return other.owner === row.owner && at - otherAt < SAME_EDIT_MS && equal(text, otherText);
    });
    if (same) dropped.push(row.key);
    else kept.push(row);
  }
  return dropped;
}

/** One three-way merge of this device's extras with one computer's, item by item. */
export function planExtrasRound(input: ExtrasRoundInput): ExtrasRound {
  const local = flattenExtras(input.extras);
  const keys = new Set([...local.keys(), ...Object.keys(input.base), ...Object.keys(input.remote)]);
  const scope = new Set<string>();
  const wanted = new Map<string, unknown>();
  const replaced: ReplacedItem[] = [];
  for (const key of keys) {
    const mine = local.get(key);
    const theirs = input.remote[key];
    if (theirs !== undefined && !understood(key, theirs)) continue;
    if (!inScope(input, key, mine)) continue;
    scope.add(key);
    const { value, lost } = chooseValue(mine, theirs, input.base[key]);
    if (lost !== undefined) {
      const copy = keepBoth(key, lost, input.createId());
      if (copy) {
        wanted.set(...copy);
        scope.add(copy[0]);
      } else replaced.push({ key, value: lost });
    }
    if (value !== undefined) wanted.set(key, value);
  }
  for (const key of duplicateVersions(wanted)) {
    wanted.delete(key);
    // Left on the computer as it is; this device neither shows it nor asks for it to be removed.
    if (input.remote[key] !== undefined) scope.delete(key);
  }
  const extras = applyItems(input.extras, wanted, scope);
  const shown = flattenExtras(extras);
  const changes: Record<string, unknown> = {};
  const base: Record<string, unknown> = { ...input.base };
  for (const key of scope) {
    const value = wanted.get(key);
    const theirs = input.remote[key];
    if (!equal(value, theirs)) changes[key] = value ?? null;
    // Only what this device really holds is agreed, or a limit here would read as a removal.
    if (value !== undefined && shown.has(key)) base[key] = value;
    else delete base[key];
  }
  return { extras: equal(extras, input.extras) ? input.extras : extras, changes, base, replaced };
}
