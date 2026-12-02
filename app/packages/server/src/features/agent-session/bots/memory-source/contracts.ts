import { z } from "zod";
import { SongConnectionMonitorSourceSchema } from "@getpaseo/protocol/song-connections";
import {
  SONG_BOT_MEMORY_SOURCE_MAX_BYTES,
  SongBotMemorySourceStatusSchema,
  type SongBotMemorySourceError,
} from "@getpaseo/protocol/song-bot-memory-source";
import type { SongConnectionMonitorSource } from "@getpaseo/protocol/song-connections";
import type { BotsConnectionsAccess } from "../connections/contracts.js";
import type { BotsRunAuditWriter } from "../run-audit/contracts.js";

export const MEMORY_SOURCE_MAX_BOTS = 32;
/** How often a saved source is read again while the host runs. */
export const MEMORY_SOURCE_REFRESH_MS = 60 * 60 * 1000;
/** How often the host looks for a source that is due. */
export const MEMORY_SOURCE_TICK_MS = 5 * 60 * 1000;
/** A copy older than this is no longer given to the Bot. */
export const MEMORY_SOURCE_STALE_MS = 24 * 60 * 60 * 1000;

export const StoredMemorySourceSchema = z.strictObject({
  agentId: z.string().min(1).max(200),
  /** Distinguishes a replaced choice from the one a read in flight started with. */
  generation: z.string().min(1).max(100),
  source: SongConnectionMonitorSourceSchema,
  status: SongBotMemorySourceStatusSchema,
  attemptedAt: z.number().int().nonnegative().nullable(),
  copiedAt: z.number().int().nonnegative().nullable(),
  truncated: z.boolean(),
  text: z.string().max(SONG_BOT_MEMORY_SOURCE_MAX_BYTES).nullable(),
});
export const MemorySourceStateSchema = z.strictObject({
  version: z.literal(1),
  sources: z.array(StoredMemorySourceSchema).max(MEMORY_SOURCE_MAX_BOTS),
});
export type StoredMemorySource = z.infer<typeof StoredMemorySourceSchema>;
export type MemorySourceState = z.infer<typeof MemorySourceStateSchema>;

export interface MemorySourcePersistence {
  /** Null when nothing was ever saved. Rejects on unreadable or unexpected content. */
  load(): Promise<unknown | null>;
  save(state: MemorySourceState): Promise<void>;
}

export class BotsMemorySourceError extends Error {
  constructor(readonly code: SongBotMemorySourceError) {
    super(code);
    this.name = "BotsMemorySourceError";
  }
}

export interface MemorySourcePorts {
  persistence: MemorySourcePersistence;
  /** The connections owner: it holds the grants, the seal and the single mediated call. */
  connections: {
    assertOwnerReadSource(
      access: BotsConnectionsAccess,
      source: SongConnectionMonitorSource,
      signal?: AbortSignal,
    ): Promise<unknown>;
    readOwnerSource(
      access: BotsConnectionsAccess,
      source: SongConnectionMonitorSource,
      signal?: AbortSignal,
    ): Promise<{ text: string; isError: boolean; truncated: boolean }>;
  };
  /** True only for a live, authorized Bot that is not paused and has memory on. */
  memoryAllowed(agentId: string): Promise<boolean>;
  audit: BotsRunAuditWriter;
  now?: () => number;
  newGeneration?: () => string;
  /** Repeats `task` until the returned function is called. */
  every?: (task: () => void, ms: number) => () => void;
  log?: (entry: Record<string, unknown>, message: string) => void;
}
