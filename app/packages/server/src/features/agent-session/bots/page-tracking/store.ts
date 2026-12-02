import { lstat, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  SongTrackingConditionSchema,
  SongTrackingIdSchema,
  SongTrackingResultSchema,
  SONG_TRACKING_MAX_TOTAL,
} from "@getpaseo/protocol/song-tracking";
import { writeFileAtomic } from "../../../../server/atomic-file.js";

/** One Tracking as the host keeps it. Nothing here is a password, cookie or token. */
export const TrackingRecordSchema = z.strictObject({
  id: SongTrackingIdSchema,
  botId: z.string().min(1).max(200),
  title: z.string().max(120),
  url: z.string().max(2048),
  condition: SongTrackingConditionSchema,
  intervalMinutes: z.number().int().safe().positive(),
  status: z.enum(["paused", "active"]),
  createdAt: z.number().int().safe().nonnegative(),
  nextCheckAt: z.number().int().safe().nonnegative().nullable(),
  checks: z.number().int().safe().nonnegative(),
  failures: z.number().int().safe().nonnegative(),
  needsSignIn: z.boolean(),
  /** Remembered so a page that needed a signed-in read is not fetched anonymously on every check. */
  signedInRead: z.boolean(),
  lastResult: SongTrackingResultSchema.nullable(),
  /** Bumped by every write; a check commits only against the revision it started from. */
  revision: z.number().int().safe().nonnegative(),
  /** What the next check compares with: a digest, and for `change` at most 200 masked lines. */
  lastHash: z.string().max(64).nullable(),
  matched: z.boolean(),
  page: z
    .strictObject({
      hash: z.string().max(64),
      timelessHash: z.string().max(64),
      lines: z.array(z.string().max(300)).max(200),
    })
    .nullable(),
  /** Counts alerts so a replayed outcome deduplicates on the same key. */
  alertSequence: z.number().int().safe().nonnegative(),
  /** A note committed with the outcome and not yet delivered. Delivered once per key. */
  notice: z.strictObject({ key: z.string().max(120), text: z.string().max(900) }).nullable(),
  deliveredKey: z.string().max(120).nullable(),
});
export type TrackingRecord = z.infer<typeof TrackingRecordSchema>;

export const TrackingStateSchema = z.strictObject({
  version: z.literal(1),
  records: z.array(TrackingRecordSchema).max(SONG_TRACKING_MAX_TOTAL),
});
export type TrackingState = z.infer<typeof TrackingStateSchema>;

export const TRACKING_STATE_MAX_BYTES = 4 * 1024 * 1024;

export interface TrackingStore {
  load(): Promise<unknown | null>;
  save(state: TrackingState): Promise<void>;
}

/** `<paseoHome>/song/page-tracking/state.json`, written atomically. One service owns the writes. */
export class FileTrackingStore implements TrackingStore {
  constructor(private readonly directory: string) {}

  async load(): Promise<unknown | null> {
    const target = path.join(this.directory, "state.json");
    try {
      const stat = await lstat(target);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > TRACKING_STATE_MAX_BYTES)
        throw new Error("SONG_TRACKING_UNAVAILABLE");
      return JSON.parse(await readFile(target, "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw new Error("SONG_TRACKING_UNAVAILABLE", { cause: error });
    }
  }

  async save(state: TrackingState): Promise<void> {
    const text = JSON.stringify(state);
    if (Buffer.byteLength(text) > TRACKING_STATE_MAX_BYTES) throw new Error("SONG_TRACKING_LIMIT");
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    await writeFileAtomic(path.join(this.directory, "state.json"), text);
  }
}
