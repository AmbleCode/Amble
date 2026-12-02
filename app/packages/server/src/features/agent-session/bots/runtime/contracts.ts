import { z } from "zod";
import type { SongRuntimeCleanup, SongRuntimeOperationKind } from "@getpaseo/protocol/song-runtime";

export type BotsRuntimeCode =
  | "SONG_RUNTIME_DENIED"
  | "SONG_RUNTIME_INVALID"
  | "SONG_RUNTIME_CONFLICT"
  | "SONG_RUNTIME_PAUSED"
  | "SONG_RUNTIME_CANCELLED"
  | "SONG_RUNTIME_UNAVAILABLE"
  | "SONG_RUNTIME_LIMIT";
export class BotsRuntimeError extends Error {
  constructor(readonly code: BotsRuntimeCode) {
    super(code);
    this.name = "SongRuntimeError";
  }
}
const revision = z.number().int().safe().nonnegative();
const timestamp = z.number().int().safe().nonnegative();
const id = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_.:-]+$/);
export const BotsRuntimeStateSchema = z.strictObject({
  version: z.literal(1),
  paused: z.boolean(),
  revision,
  updatedAt: timestamp,
  requestId: id.nullable(),
  agents: z
    .array(z.strictObject({ agentId: id, dotId: id }))
    .max(2048)
    .default([]),
});
export const BotsRuntimeFenceSchema = z.strictObject({
  version: z.literal(1),
  revision: revision.refine((value) => value > 0),
  updatedAt: timestamp,
  requestId: id,
});
export type BotsRuntimeState = z.infer<typeof BotsRuntimeStateSchema>;
export type BotsRuntimeFence = z.infer<typeof BotsRuntimeFenceSchema>;
export interface BotsRuntimePersistence {
  load(ownerId: string): Promise<unknown | null>;
  save(ownerId: string, state: BotsRuntimeState): Promise<void>;
  loadFence(ownerId: string): Promise<unknown | null>;
  /** Write a pause barrier before the mutable state. Never clear it on resume. */
  fence(ownerId: string, fence: BotsRuntimeFence): Promise<void>;
}
export interface BotsRuntimeAccess {
  ownerId: string;
  actor: "owner";
  authorize(): Promise<boolean>;
  authorizeAgent?(agentId: string): Promise<boolean>;
}
export interface BotsRuntimeActiveOperation {
  id: string;
  kind: SongRuntimeOperationKind;
  /** Must capture an exact run/call identity; never stop an unobserved replacement. */
  stop(): Promise<"stopped" | "not_current">;
}
export interface BotsRuntimePorts {
  persistence: BotsRuntimePersistence;
  /** Trusted current host binding, including previously enrolled managed Slack agents. */
  isSongAgent(ownerId: string, agentId: string): Promise<boolean>;
  /** Snapshot only this owner's Song operations. No unrelated agent-wide stop. */
  activeOperations?(ownerId: string): Promise<BotsRuntimeActiveOperation[]>;
  now?(): number;
  newId?(): string;
}
export interface BotsRuntimeLease {
  readonly signal: AbortSignal;
  /** Pause/resume generation, for invalidating retained external snapshots. */
  readonly revision: number;
  /** Revalidate after awaits and before external side effects or outgoing evidence. */
  assertCurrent(): Promise<void>;
  release(outcome?: "stopped" | "failed"): void;
}
export type { SongRuntimeCleanup };
