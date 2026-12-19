// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import { createHash } from "node:crypto";
import { z } from "zod";

/**
 * Host-side contracts for a Bot's durable computer home.
 *
 * A home is a bounded, portable snapshot of text files plus the browser identity that belongs
 * to that home. Home ids, paths, sizes and the browser generation fence are validated here so
 * every host surface (sandbox provider, browser broker, persistence) agrees on one shape.
 */

export const HOME_MODES = ["team", "private"] as const;
export const HomeModeSchema = z.enum(HOME_MODES);
export type HomeMode = z.infer<typeof HomeModeSchema>;

export const HOME_ID_MAX_LENGTH = 200;
export const BOT_ID_MAX_LENGTH = 200;
export const PROFILE_KEY_MAX_LENGTH = 200;
export const SAFE_RELATIVE_PATH_MAX_LENGTH = 256;
export const HOME_CHECKPOINT_MAX_FILES = 500;
export const HOME_CHECKPOINT_MAX_FILE_BYTES = 256 * 1024;
export const HOME_CHECKPOINT_MAX_TOTAL_BYTES = 2 * 1024 * 1024;
export const MAX_HOME_FILES = HOME_CHECKPOINT_MAX_FILES;
export const MAX_HOME_FILE_BYTES = HOME_CHECKPOINT_MAX_FILE_BYTES;
export const MAX_HOME_TOTAL_BYTES = HOME_CHECKPOINT_MAX_TOTAL_BYTES;
export const MAX_HOME_PATH_LENGTH = SAFE_RELATIVE_PATH_MAX_LENGTH;

const textEncoder = new TextEncoder();

export function utf8ByteLength(value: string): number {
  return textEncoder.encode(value).byteLength;
}

export type ComputerHomeErrorCode =
  | "INVALID_HOME_ID"
  | "INVALID_INPUT"
  | "FILE_LIMIT"
  | "DUPLICATE_PATH"
  | "PROFILE_KEY_MISMATCH"
  | "INVALID_BOT_ID"
  | "INVALID_MODE"
  | "INVALID_TIMESTAMP"
  | "INVALID_FILES"
  | "INVALID_PATH"
  | "INVALID_CONTENT"
  | "TOO_MANY_FILES"
  | "FILE_TOO_LARGE"
  | "TOTAL_TOO_LARGE"
  | "INVALID_CHECKPOINT"
  | "INVALID_BROWSER"
  | "INVALID_GENERATION"
  | "HOME_MISMATCH"
  | "BOT_MISMATCH"
  | "MODE_MISMATCH"
  | "PREVIOUS_HOME_MISMATCH"
  | "CHECKPOINT_TOO_LARGE";

export class ComputerHomeError extends Error {
  constructor(
    readonly code: ComputerHomeErrorCode,
    message: string = code,
  ) {
    super(message);
    this.name = "ComputerHomeError";
  }
}

function isCleanIdentifier(value: string): boolean {
  return value.trim().length > 0 && !/\p{Cc}/u.test(value);
}

export const HomeIdSchema = z
  .string()
  .min(1)
  .max(HOME_ID_MAX_LENGTH)
  .refine(isCleanIdentifier, { message: "Invalid home id" });

export const BotIdSchema = z
  .string()
  .min(1)
  .max(BOT_ID_MAX_LENGTH)
  .refine(isCleanIdentifier, { message: "Invalid bot id" });

/**
 * A home path is always relative, uses forward slashes, and cannot escape the home directory.
 * Backslashes, drive letters, absolute paths, empty segments, dot segments and control
 * characters are rejected outright instead of being normalised, so the stored path is exactly
 * the path a provider materialises.
 */
export function isSafeRelativePath(value: string): boolean {
  if (typeof value !== "string") return false;
  if (value.length === 0 || value.length > SAFE_RELATIVE_PATH_MAX_LENGTH) return false;
  if (value.startsWith("/") || value.includes("\\") || value.includes("\0")) return false;
  if (value.includes(":")) return false;
  if (/\p{Cc}/u.test(value)) return false;
  const segments = value.split("/");
  for (const segment of segments) {
    if (segment.length === 0 || segment === "." || segment === "..") return false;
    if (segment !== segment.trim()) return false;
  }
  return true;
}

export function isSafeHomeRelativePath(value: string): boolean {
  return isSafeRelativePath(value);
}

export const RelativePathSchema = z
  .string()
  .max(SAFE_RELATIVE_PATH_MAX_LENGTH)
  .refine(isSafeRelativePath, { message: "Unsafe relative home path" });

export const HomeFileContentSchema = z
  .string()
  .refine((value) => utf8ByteLength(value) <= HOME_CHECKPOINT_MAX_FILE_BYTES, {
    message: `A home file may hold at most ${HOME_CHECKPOINT_MAX_FILE_BYTES} bytes of text`,
  });

export function totalFileBytes(files: Readonly<Record<string, string>>): number {
  let total = 0;
  for (const content of Object.values(files)) total += utf8ByteLength(content);
  return total;
}

export const HomeFileMapSchema = z
  .record(RelativePathSchema, HomeFileContentSchema)
  .refine((files) => Object.keys(files).length <= HOME_CHECKPOINT_MAX_FILES, {
    message: `A home checkpoint may hold at most ${HOME_CHECKPOINT_MAX_FILES} files`,
  })
  .refine((files) => totalFileBytes(files) <= HOME_CHECKPOINT_MAX_TOTAL_BYTES, {
    message: `A home checkpoint may hold at most ${HOME_CHECKPOINT_MAX_TOTAL_BYTES} bytes`,
  });
export type HomeFiles = z.infer<typeof HomeFileMapSchema>;

export const HomeBrowserIdentitySchema = z.strictObject({
  profileKey: z
    .string()
    .min(1)
    .max(PROFILE_KEY_MAX_LENGTH)
    .refine((value) => value.trim().length > 0, { message: "Browser profile key is empty" }),
  checkpointVersion: z.number().int().nonnegative(),
});
export type HomeBrowserIdentity = z.infer<typeof HomeBrowserIdentitySchema>;

export const HomeCheckpointSchema = z.strictObject({
  version: z.literal(1),
  homeId: HomeIdSchema,
  botId: BotIdSchema,
  mode: HomeModeSchema,
  createdAt: z.number().int().nonnegative(),
  generation: z.number().int().positive(),
  files: HomeFileMapSchema,
  browser: HomeBrowserIdentitySchema,
});
export type HomeCheckpoint = z.infer<typeof HomeCheckpointSchema>;

function shortDigest(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 40);
}

/**
 * Deterministic browser profile key for a home.
 *
 * Team homes share one browser identity across every bot (the bot id is ignored). Private
 * homes isolate the key by home id and, when supplied, bot id, so a private bot never opens
 * the team's browser profile.
 */
export function browserProfileKeyForHome(homeId: string, mode: HomeMode, botId?: string): string {
  const parsedHome = HomeIdSchema.safeParse(homeId);
  if (!parsedHome.success) throw new ComputerHomeError("INVALID_HOME_ID");
  const parsedMode = HomeModeSchema.safeParse(mode);
  if (!parsedMode.success) throw new ComputerHomeError("INVALID_MODE");
  if (parsedMode.data === "team") {
    return `home-team-${shortDigest(`team\0${homeId}`)}`;
  }
  if (botId !== undefined) {
    const parsedBot = BotIdSchema.safeParse(botId);
    if (!parsedBot.success) throw new ComputerHomeError("INVALID_BOT_ID");
    return `home-private-${shortDigest(`private\0${homeId}\0${botId}`)}`;
  }
  return `home-private-${shortDigest(`private\0${homeId}`)}`;
}

export const CreateHomeCheckpointInputSchema = z.strictObject({
  homeId: HomeIdSchema,
  botId: BotIdSchema,
  mode: HomeModeSchema,
  files: z.record(z.string(), z.string()),
  now: z.number().int().nonnegative(),
  generation: z.number().int().positive().optional(),
  browser: z.strictObject({
    profileKey: z.string().min(1).max(PROFILE_KEY_MAX_LENGTH).optional(),
    checkpointVersion: z.number().int().nonnegative(),
  }),
});
export type CreateHomeCheckpointInput = z.input<typeof CreateHomeCheckpointInputSchema>;

export const RestoreHomeCheckpointOptionsSchema = z.strictObject({
  homeId: HomeIdSchema.optional(),
  botId: BotIdSchema.optional(),
  mode: HomeModeSchema,
  now: z.number().int().nonnegative(),
});
export type RestoreHomeCheckpointOptions = z.input<typeof RestoreHomeCheckpointOptionsSchema>;

export interface RestoredHome {
  homeId: string;
  botId: string;
  mode: HomeMode;
  generation: number;
  createdAt: number;
  restoredAt: number;
  files: Record<string, string>;
  browser: {
    homeId: string;
    profileKey: string;
    checkpointVersion: number;
  };
}

export const BrowserCheckpointRefSchema = z.strictObject({
  homeId: HomeIdSchema,
  profileKey: z.string().min(1).max(PROFILE_KEY_MAX_LENGTH),
  generation: z.number().int().positive(),
  checkpointVersion: z.number().int().nonnegative(),
});
export type BrowserCheckpointRef = z.infer<typeof BrowserCheckpointRefSchema>;

export type BrowserCheckpointRejection =
  | "INVALID_BROWSER_CHECKPOINT"
  | "HOME_MISMATCH"
  | "PROFILE_MISMATCH"
  | "GENERATION_MISMATCH"
  | "STALE_GENERATION"
  | "STALE_CHECKPOINT";

export type BrowserCheckpointDecision =
  | { accepted: true }
  | { accepted: false; reason: BrowserCheckpointRejection };

/**
 * Generation fence for browser identity carryover. An incoming checkpoint is accepted only
 * when it belongs to the same home, profile and generation, and advances the checkpoint
 * version strictly. Older generations and stale or replayed checkpoints are refused.
 */
export function acceptBrowserCheckpoint(
  current: BrowserCheckpointRef,
  incoming: BrowserCheckpointRef,
): BrowserCheckpointDecision {
  const parsedCurrent = BrowserCheckpointRefSchema.safeParse(current);
  const parsedIncoming = BrowserCheckpointRefSchema.safeParse(incoming);
  if (!parsedCurrent.success || !parsedIncoming.success) {
    return { accepted: false, reason: "INVALID_BROWSER_CHECKPOINT" };
  }
  const base = parsedCurrent.data;
  const next = parsedIncoming.data;
  if (next.homeId !== base.homeId) return { accepted: false, reason: "HOME_MISMATCH" };
  if (next.profileKey !== base.profileKey) return { accepted: false, reason: "PROFILE_MISMATCH" };
  if (next.generation < base.generation) return { accepted: false, reason: "STALE_GENERATION" };
  if (next.generation > base.generation) return { accepted: false, reason: "GENERATION_MISMATCH" };
  if (next.checkpointVersion <= base.checkpointVersion) {
    return { accepted: false, reason: "STALE_CHECKPOINT" };
  }
  return { accepted: true };
}
