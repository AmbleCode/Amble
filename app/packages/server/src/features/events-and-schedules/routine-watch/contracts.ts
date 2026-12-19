// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import { z } from "zod";

export const ROUTINE_WATCH_STATE_VERSION = 1 as const;
export const MAX_TRACKED_ITEMS = 500;
export const TRACKED_TTL_MS = 30 * 24 * 60 * 60 * 1_000;
export const MAX_SNAPSHOT_CHARS = 65_536;
export const MAX_ITEM_CHARS = 512;
export const MAX_FILTER_TERMS = 32;
export const MAX_FILTER_TERM_CHARS = 256;
export const MAX_STATE_BYTES = 1_048_576;

export const WatchFilterSchema = z
  .strictObject({
    contains: z
      .array(z.string().trim().min(1).max(MAX_FILTER_TERM_CHARS))
      .min(1)
      .max(MAX_FILTER_TERMS)
      .optional(),
    equals: z.string().trim().min(1).max(MAX_SNAPSHOT_CHARS).optional(),
  })
  .superRefine((filter, context) => {
    if (filter.contains === undefined && filter.equals === undefined) {
      context.addIssue({
        code: "custom",
        message: "Watch filter must define contains, equals or both",
      });
    }
  });

export const TrackedItemSchema = z
  .strictObject({
    fingerprint: z.string().regex(/^[a-f0-9]{64}$/u),
    label: z.string().min(1).max(MAX_ITEM_CHARS),
    firstSeenAt: z.number().int().nonnegative(),
    lastReportedAt: z.number().int().nonnegative(),
  })
  .refine((item) => item.lastReportedAt >= item.firstSeenAt, {
    message: "lastReportedAt must not precede firstSeenAt",
    path: ["lastReportedAt"],
  });

export const WatchStateSchema = z
  .strictObject({
    version: z.literal(ROUTINE_WATCH_STATE_VERSION),
    lastSnapshot: z.string().max(MAX_SNAPSHOT_CHARS).nullable(),
    tracked: z.array(TrackedItemSchema).max(MAX_TRACKED_ITEMS),
  })
  .superRefine((state, context) => {
    const fingerprints = new Set(state.tracked.map((item) => item.fingerprint));
    if (fingerprints.size !== state.tracked.length) {
      context.addIssue({
        code: "custom",
        message: "Tracked items must have unique fingerprints",
      });
    }
  });

export type WatchFilter = z.infer<typeof WatchFilterSchema>;
export type TrackedItem = z.infer<typeof TrackedItemSchema>;
export type WatchState = z.infer<typeof WatchStateSchema>;

export function createEmptyWatchState(): WatchState {
  return { version: ROUTINE_WATCH_STATE_VERSION, lastSnapshot: null, tracked: [] };
}
