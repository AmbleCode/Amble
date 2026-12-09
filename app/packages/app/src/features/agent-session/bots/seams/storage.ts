// Device-only Bots data: which Bots are pinned and which are hidden from the list, and which Bots
// layout this device shows. Each lives under its own key, never inside the strict `amble-dots-v1`
// document, so older releases keep reading that one. Nothing here is a secret: Bot ids and a choice.
import { z } from "zod";
import AsyncStorage from "@/storage/legacy-key-storage";

export const ROSTER_KEY = "amble-bots-roster-v1";
export const UI_KEY = "amble-bots-ui-v1";

const id = z.string().min(1).max(120);
const RosterSchema = z.object({
  version: z.literal(1),
  pinned: z.array(id).max(64),
  hidden: z.array(id).max(64),
});
export type Roster = z.infer<typeof RosterSchema>;

export const EMPTY_ROSTER: Roster = { version: 1, pinned: [], hidden: [] };

export interface KeyStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

let store: KeyStore = AsyncStorage;

/** For tests: read and write another store. */
export function setKeyStoreForTests(next: KeyStore): void {
  store = next;
}

/** The roster as saved, or an empty one when nothing (or nothing valid) is saved. */
export function parseRoster(raw: string | null): Roster {
  if (!raw) return EMPTY_ROSTER;
  try {
    const parsed = RosterSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : EMPTY_ROSTER;
  } catch {
    return EMPTY_ROSTER;
  }
}

export async function readRoster(): Promise<Roster> {
  return parseRoster(await store.getItem(ROSTER_KEY));
}

/** Writes the roster after validating it, so the key only ever holds ids. */
export async function writeRoster(roster: Roster): Promise<void> {
  await store.setItem(ROSTER_KEY, JSON.stringify(RosterSchema.parse(roster)));
}

const UiSchema = z.object({
  version: z.literal(1),
  layout: z.enum(["current", "next"]),
});
/** This device's Bots layout choice. It holds no Bot data and no secret. */
export type BotsUi = z.infer<typeof UiSchema>;

// Owner decision 2026-12-09: the new layout is the default. A layout this device saved still wins.
export const DEFAULT_UI: BotsUi = { version: 1, layout: "next" };

/** The layout choice as saved, or the default layout when nothing (or nothing valid) is saved. */
export function parseUi(raw: string | null): BotsUi {
  if (!raw) return DEFAULT_UI;
  try {
    const parsed = UiSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : DEFAULT_UI;
  } catch {
    return DEFAULT_UI;
  }
}

export async function readUi(): Promise<BotsUi> {
  return parseUi(await store.getItem(UI_KEY));
}

/** Saves the layout choice under its own key, never inside the Bots document. */
export async function writeUi(ui: BotsUi): Promise<void> {
  await store.setItem(UI_KEY, JSON.stringify(UiSchema.parse(ui)));
}
