import { z } from "zod";
import { BotsModelBindingSchema } from "../../model";
import {
  BookmarkSchema,
  BotVersionSchema,
  PlaybookSchema,
  PresetSchema,
  BOOKMARK_LIMIT,
  HISTORY_LIMIT,
  PLAYBOOK_LIMIT,
  PRESET_LIMIT,
  type BotExtras,
} from "../model";

/**
 * The extras as small keyed items, which is what a computer keeps. `draftAdditions` stays on the
 * device: it only lets this device resend the same text.
 */
export type ExtrasItems = ReadonlyMap<string, unknown>;

const schemas: Record<string, z.ZodType> = {
  pb: PlaybookSchema,
  ver: BotVersionSchema,
  mark: BookmarkSchema,
  preset: PresetSchema,
  "team-text": z.string().max(8000),
  "team-color": z.string().max(200),
  "new-bot-model": BotsModelBindingSchema,
};

export const itemKind = (key: string) => key.split("/", 1)[0] ?? "";
/** The Bot or project an item belongs to. */
export const itemOwner = (key: string) => key.split("/")[1] ?? "";

/** False for a kind or shape from a newer app, which is then left exactly where it is. */
export function understood(key: string, value: unknown): boolean {
  return schemas[itemKind(key)]?.safeParse(value).success === true;
}

export function flattenExtras(extras: BotExtras): Map<string, unknown> {
  const items = new Map<string, unknown>();
  for (const [botId, list] of Object.entries(extras.playbooks))
    for (const playbook of list) items.set(`pb/${botId}/${playbook.id}`, playbook);
  for (const [botId, list] of Object.entries(extras.history))
    for (const version of list) items.set(`ver/${botId}/${version.at}`, version);
  for (const mark of extras.bookmarks) items.set(`mark/${mark.botId}/${mark.id}`, mark);
  for (const preset of extras.presets) items.set(`preset/${preset.id}`, preset);
  for (const [projectId, text] of Object.entries(extras.teamInstructions))
    items.set(`team-text/${projectId}`, text);
  for (const [projectId, color] of Object.entries(extras.teamColors ?? {}))
    items.set(`team-color/${projectId}`, color);
  if (extras.newBotModel) items.set("new-bot-model", extras.newBotModel);
  return items;
}

/** Keeps the order this device shows, adds what is new, and stops at the device's limit. */
function mergeList<T>(
  current: readonly T[],
  keyOf: (row: T) => string,
  wanted: Map<string, unknown>,
  scope: ReadonlySet<string>,
): T[] {
  const rows: T[] = [];
  const placed = new Set<string>();
  for (const row of current) {
    const key = keyOf(row);
    placed.add(key);
    if (!scope.has(key)) rows.push(row);
    else if (wanted.has(key)) rows.push(wanted.get(key) as T);
  }
  for (const [key, value] of wanted) if (!placed.has(key)) rows.push(value as T);
  return rows;
}

function mergeRecords<T>(
  current: Record<string, T[]>,
  prefix: string,
  keyOf: (row: T) => string,
  wanted: Map<string, unknown>,
  scope: ReadonlySet<string>,
  trim: (rows: T[]) => T[],
): Record<string, T[]> {
  const owners = new Set(Object.keys(current));
  for (const key of wanted.keys()) if (itemKind(key) === prefix) owners.add(itemOwner(key));
  const next: Record<string, T[]> = {};
  for (const owner of owners) {
    const start = `${prefix}/${owner}/`;
    const mine = new Map([...wanted].filter(([key]) => key.startsWith(start)));
    const rows = trim(mergeList(current[owner] ?? [], (row) => start + keyOf(row), mine, scope));
    if (rows.length) next[owner] = rows;
  }
  return next;
}

function mergeValues(
  current: Record<string, string>,
  prefix: string,
  wanted: Map<string, unknown>,
  scope: ReadonlySet<string>,
): Record<string, string> {
  const next = new Map(Object.entries(current));
  for (const key of scope)
    if (itemKind(key) === prefix && !wanted.has(key)) next.delete(itemOwner(key));
  for (const [key, value] of wanted)
    if (itemKind(key) === prefix) next.set(itemOwner(key), value as string);
  return Object.fromEntries(next);
}

/** The device document with every item in `scope` set to what `wanted` holds for it. */
export function applyItems(
  extras: BotExtras,
  wanted: Map<string, unknown>,
  scope: ReadonlySet<string>,
): BotExtras {
  const only = (kind: string) => new Map([...wanted].filter(([key]) => itemKind(key) === kind));
  const next: BotExtras = {
    ...extras,
    playbooks: mergeRecords(
      extras.playbooks,
      "pb",
      (playbook) => playbook.id,
      wanted,
      scope,
      (rows) => rows.slice(0, PLAYBOOK_LIMIT),
    ),
    history: mergeRecords(
      extras.history,
      "ver",
      (version) => String(version.at),
      wanted,
      scope,
      (rows) => rows.toSorted((a, b) => a.at - b.at).slice(-HISTORY_LIMIT),
    ),
    bookmarks: mergeList(
      extras.bookmarks,
      (mark) => `mark/${mark.botId}/${mark.id}`,
      only("mark"),
      scope,
    ).slice(-BOOKMARK_LIMIT),
    presets: mergeList(
      extras.presets,
      (preset) => `preset/${preset.id}`,
      only("preset"),
      scope,
    ).slice(0, PRESET_LIMIT),
    teamInstructions: mergeValues(extras.teamInstructions, "team-text", wanted, scope),
  };
  const colors = mergeValues(extras.teamColors ?? {}, "team-color", wanted, scope);
  if (Object.keys(colors).length || extras.teamColors) next.teamColors = colors;
  const model = wanted.get("new-bot-model") as BotExtras["newBotModel"];
  if (model) next.newBotModel = model;
  else if (scope.has("new-bot-model")) delete next.newBotModel;
  return next;
}
