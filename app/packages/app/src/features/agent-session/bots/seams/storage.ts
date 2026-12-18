// Device-only Bots data: which Bots are pinned and which are hidden from the list. It lives under
// its own key, never inside the strict `amble-dots-v1` document, so older releases keep reading
// that one. Nothing here is a secret: Bot ids only. (Releases up to 0.2.5 also saved a layout
// choice under `amble-bots-ui-v1`; there is one layout now, and that key is left as it is.)
import { z } from "zod";
import AsyncStorage from "@/storage/legacy-key-storage";

export const ROSTER_KEY = "amble-bots-roster-v1";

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
