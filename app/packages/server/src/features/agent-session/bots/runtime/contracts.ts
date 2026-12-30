import { z } from "zod";
import type { BotRuntimeCleanup, BotRuntimeOperationKind } from "@getpaseo/protocol/bot-runtime";
import type { BotPauseStore } from "./bot-pause.js";
import type { BotNotifyStore } from "./bot-notify.js";

export type BotsRuntimeCode =
  | "BOT_RUNTIME_DENIED"
  | "BOT_RUNTIME_INVALID"
  | "BOT_RUNTIME_CONFLICT"
  | "BOT_RUNTIME_PAUSED"
  | "BOT_RUNTIME_CANCELLED"
  | "BOT_RUNTIME_UNAVAILABLE"
  | "BOT_RUNTIME_LIMIT";
export class BotsRuntimeError extends Error {
  constructor(readonly code: BotsRuntimeCode) {
    super(code);
    this.name = "BotRuntimeError";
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
  kind: BotRuntimeOperationKind;
  /** Must capture an exact run/call identity; never stop an unobserved replacement. */
  stop(): Promise<"stopped" | "not_current">;
}
export interface BotsRuntimePorts {
  persistence: BotsRuntimePersistence;
  /** Bots the Owner paused one at a time; absent hosts pause only all of them together. */
  botPauses?: BotPauseStore;
  /** Each Bot's notification level; absent hosts notify for everything. */
  botNotify?: BotNotifyStore;
  /** Trusted current host binding, including previously enrolled managed Slack agents. */
  isBotAgent(ownerId: string, agentId: string): Promise<boolean>;
  /**
   * The Bots this computer's own records name for the conversation: its Space grant and its chat
   * link. Empty when nothing here names one.
   */
  recordedDotIds?(ownerId: string, agentId: string): Promise<readonly string[]>;
  /** Snapshot only this owner's Bot operations. No unrelated agent-wide stop. */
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
export type { BotRuntimeCleanup };
