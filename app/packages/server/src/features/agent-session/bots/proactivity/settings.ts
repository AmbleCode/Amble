import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { writePrivateFileAtomic } from "../../../../server/private-files.js";

const MAX_ITEMS = 20;
const MAX_ITEM = 240;
const MAX_STYLE = 400;

const Items = z.array(z.string().trim().min(1).max(MAX_ITEM)).max(MAX_ITEMS);

export const LOOK_SLOTS = ["morning", "afternoon", "evening"] as const;
export type LookSlot = (typeof LOOK_SLOTS)[number];

/** Repeating schedules, the same presets as the Bot run-frequency picker. */
export const LOOK_EVERY = ["15m", "30m", "hourly", "daily"] as const;
export type LookEvery = (typeof LOOK_EVERY)[number];

export const ProactivitySettingsSchema = z.object({
  /** False when the person does not want Bots to look in the background or bring things up. */
  enabled: z.boolean(),
  wantsToHear: Items,
  doNotWantToHear: Items,
  /** How they like it, in their words: short, one message a day, no emoji. */
  style: z.string().trim().max(MAX_STYLE),
  /** When Bots look in the background on their own. Empty means never; asked about, not assumed. */
  lookTimes: z.array(z.enum(LOOK_SLOTS)).max(3),
  /** A repeating schedule instead of times of day; when set, `lookTimes` is ignored. */
  lookEvery: z.enum(LOOK_EVERY).nullable(),
  /** Kinds of action they have said a Bot may take without asking first. */
  allowedWithoutAsking: Items,
  /** Don't wake a Bot for a repeating look when nothing has happened. */
  skipQuietLooks: z.boolean(),
  /**
   * Most background looks a day across all Bots; null, the default, is no limit. Only looks are
   * counted: the person's messages and the work they set up never are. The daily ceiling follows
   * AtlasOmnia/ruby-for-hermes `core/ruby/caps.py`, MIT; see legal/third-party-notices.txt.
   */
  dailyLookLimit: z.number().int().min(1).max(500).nullable(),
});

export type ProactivitySettings = z.infer<typeof ProactivitySettingsSchema>;

export const ProactivityUpdateSchema = ProactivitySettingsSchema.partial();
export type ProactivityUpdate = z.infer<typeof ProactivityUpdateSchema>;

export const DEFAULT_PROACTIVITY_SETTINGS: ProactivitySettings = {
  enabled: true,
  wantsToHear: [],
  doNotWantToHear: [],
  style: "",
  lookTimes: ["morning"],
  lookEvery: null,
  allowedWithoutAsking: [],
  skipQuietLooks: true,
  dailyLookLimit: null,
};

/**
 * What the person has said about proactive work, one record for the host's owner, kept at
 * `<home>/bot/proactivity/settings.json`. Bots read it at the start of a run; it never grants a
 * permission, because Amble's own approvals decide what a Bot may do.
 */
export class ProactivitySettingsStore {
  private readonly file: string;
  private writes: Promise<unknown> = Promise.resolve();

  constructor(home: string) {
    this.file = path.join(home, "bot", "proactivity", "settings.json");
  }

  async get(): Promise<ProactivitySettings> {
    try {
      const raw = JSON.parse(await readFile(this.file, "utf8")) as unknown;
      return ProactivitySettingsSchema.parse({
        ...DEFAULT_PROACTIVITY_SETTINGS,
        ...(raw as object),
      });
    } catch {
      return { ...DEFAULT_PROACTIVITY_SETTINGS };
    }
  }

  /** Fields given replace the stored ones; fields left out stay as they were. */
  update(change: ProactivityUpdate): Promise<ProactivitySettings> {
    const run = async () => {
      const next = ProactivitySettingsSchema.parse({ ...(await this.get()), ...change });
      await writePrivateFileAtomic(this.file, JSON.stringify(next), { ownerOnlyAcl: true });
      return next;
    };
    const result = this.writes.then(run, run);
    this.writes = result.catch(() => undefined);
    return result;
  }
}
