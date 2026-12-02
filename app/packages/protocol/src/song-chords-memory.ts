import { z } from "zod";

// COMPAT(songChordsMemory): additive wire shapes for the Chords bot Memory owner review.
// Hosts advertise server_info.features.songChordsMemory only when the Memory mount is built;
// older peers never send or receive these messages. Every field a newer peer may add is optional.
const Id = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[A-Za-z0-9_.:-]+$/);
const Digest = z.string().regex(/^[a-f0-9]{64}$/);

export const SongChordsMemoryEvidenceSchema = z.strictObject({
  kind: z.enum(["message", "manual-decision"]),
  conversationId: z.string().max(200).nullable(),
  messageId: z.string().max(200).nullable(),
  decisionId: z.string().max(200).nullable(),
  revision: z.string().max(200),
});

export const SongChordsMemoryProposalSchema = z.strictObject({
  id: Id,
  /** SHA-256 over the immutable proposal body; the owner decides exactly this digest. */
  digest: Digest,
  botId: Id,
  action: z.enum(["add", "patch", "remove"]),
  title: z.string().max(120),
  /** The resulting entry text the owner sees. For `remove`, the entry that will stop being recalled. */
  text: z.string().max(4000),
  /** Memory revision the bot saw. Apply fails closed if it has moved. */
  memoryRevision: z.string().max(200),
  scanSeverity: z.enum(["none", "review", "block-recommended"]),
  /** A scan that did not run is not a clean scan. */
  scanAvailable: z.boolean(),
  evidence: z.array(SongChordsMemoryEvidenceSchema).max(8),
  createdAt: z.number().int().safe().nonnegative(),
});
export type SongChordsMemoryProposal = z.infer<typeof SongChordsMemoryProposalSchema>;

export const SongChordsMemoryRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list"), botId: Id }),
  z.strictObject({
    action: z.literal("decide"),
    botId: Id,
    proposalId: Id,
    /** Digest of the proposal the owner was shown. A changed proposal fails closed. */
    expectedDigest: Digest,
    decision: z.enum(["approve", "decline"]),
  }),
]);
export type SongChordsMemoryRequest = z.infer<typeof SongChordsMemoryRequestSchema>;

export const SongChordsMemoryResultSchema = z.strictObject({
  proposals: z.array(SongChordsMemoryProposalSchema).max(128),
  /**
   * Set only for a decide request. `unknown` means the write may or may not have landed; the
   * client must re-read Memory and never retry as if nothing happened (`rereadRequired`).
   */
  outcome: z.enum(["applied", "declined", "unknown"]).nullable(),
  rereadRequired: z.boolean(),
});
export type SongChordsMemoryResult = z.infer<typeof SongChordsMemoryResultSchema>;

export const SongChordsMemoryCallRequestSchema = z.strictObject({
  type: z.literal("song.chords-memory.request"),
  requestId: Id,
  request: SongChordsMemoryRequestSchema,
});
export const SongChordsMemoryCallResponseSchema = z.strictObject({
  type: z.literal("song.chords-memory.response"),
  payload: z.strictObject({
    requestId: Id,
    result: SongChordsMemoryResultSchema.nullable(),
    error: z.string().max(160).nullable(),
  }),
});
