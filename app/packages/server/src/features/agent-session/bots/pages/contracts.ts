import { z } from "zod";
import {
  SongAgentBindingSchema,
  SongPageSchema,
  SongPageReceiptSchema,
  SongPageReviewSchema,
  SongSpaceSchema,
  type SongPageReview,
  type SongPageSource,
  type SongAgentBinding,
} from "@getpaseo/protocol/song-pages";

/** Supplied by authenticated host composition, never by a tool or RPC argument. */
export interface BotsPagesAccess {
  ownerId: string;
  actor: "owner" | "agent";
  agentId?: string;
  /** Recheck current device, project (when applicable), session and specialist policy. */
  authorize(): Promise<boolean>;
  /** Required for owner-side binding/export; checks the canonical agent's current owner/scope. */
  authorizeAgent?(agentId: string): Promise<boolean>;
}

export interface BotsConversationSnapshot {
  epoch: string;
  sequence: number;
  messages: Array<{ role: string; text: string }>;
}
export interface BotsPagesPorts {
  /** Host-private frozen channel scope; null only for an ordinary agent. */
  agentCeiling?(
    agentId: string,
  ): Promise<Pick<SongAgentBinding, "dotId" | "spaceIds" | "defaultSpaceId" | "mode"> | null>;
  persistence: BotsPagesPersistence;
  readConversation?(
    access: BotsPagesAccess,
    agentId: string,
    signal?: AbortSignal,
  ): Promise<BotsConversationSnapshot>;
  now?: () => number;
  newId?: () => string;
  /** Optional projection through the existing canonical attention owner; never a second decision writer. */
  onReviewWaiting?(agentId: string, review: SongPageReview): (() => void) | void;
  /** Synchronous token fence before binding persistence. Must not do IO or reenter Pages. */
  onBindingInvalidated?(agentId: string): void;
  /** Runs after the metadata lane releases; may cancel work that reenters this service. */
  onBindingChanged?(agentId: string): Promise<void> | void;
}

export const BotsPagesStateSchema = z.strictObject({
  version: z.literal(1),
  spaces: z.array(SongSpaceSchema).max(64),
  pages: z.array(SongPageSchema).max(256),
  bindings: z.array(SongAgentBindingSchema).max(512),
  reviews: z.array(SongPageReviewSchema).max(128),
  receipts: z.array(SongPageReceiptSchema).max(512),
});
export type BotsPagesState = z.infer<typeof BotsPagesStateSchema>;
export type BotsPageReceipt = z.infer<typeof SongPageReceiptSchema>;
/** Durable exact-ID lookups; never enumerate the whole lifetime archive. One service owns writes. */
export interface BotsPagesArchive {
  receipt(ownerId: string, requestId: string): Promise<BotsPageReceipt | null>;
  review(ownerId: string, reviewId: string): Promise<SongPageReview | null>;
  reviewRequest(ownerId: string, requestId: string): Promise<SongPageReview | null>;
  putReceipt(ownerId: string, receipt: BotsPageReceipt): Promise<void>;
  putReview(ownerId: string, review: SongPageReview): Promise<void>;
  pageUsed(ownerId: string, pageId: string): Promise<boolean>;
  rememberPage(ownerId: string, pageId: string, source?: SongPageSource | null): Promise<void>;
  bindingRevision(ownerId: string, agentId: string): Promise<number>;
  rememberBindingRevision(ownerId: string, agentId: string, revision: number): Promise<void>;
}
export interface BotsPagesPersistence {
  readonly archive?: BotsPagesArchive;
  load(ownerId: string): Promise<unknown | null>;
  /** One service/writer owns this store. Atomic replacement; never resets corrupt bytes. */
  save(ownerId: string, state: BotsPagesState): Promise<void>;
}
export type BotsPagesFailure =
  | "SONG_PAGES_DENIED"
  | "SONG_PAGES_INVALID"
  | "SONG_PAGES_NOT_FOUND"
  | "SONG_PAGES_CONFLICT"
  | "SONG_PAGES_REVIEW_CHANGED"
  | "SONG_PAGES_LIMIT"
  | "SONG_PAGES_EMPTY_HISTORY"
  | "SONG_PAGES_CANCELLED"
  | "SONG_PAGES_REVIEW_TIMEOUT"
  | "SONG_PAGES_UNAVAILABLE";
export class BotsPagesError extends Error {
  constructor(readonly code: BotsPagesFailure) {
    super(code);
    this.name = "SongPagesError";
  }
}

export class BotsPagesReviewWaitError extends BotsPagesError {
  constructor(
    code: BotsPagesFailure,
    readonly reviewId: string,
    readonly digest: string,
  ) {
    super(code);
  }
}
