/*
 * The review states and the batched-notes wording are adapted from Conduit's desktop client,
 * src/main/studio/production.ts (approveAsset, declineAsset, submit, deliver) and
 * src/renderer/src/studio/Shelf.tsx at cc86cae54b124c5a0247ee65d67c8853e690e04e.
 * Copyright (c) 2026 Eric. MIT licence: see LICENSE-conduit-desktop.
 */
import { z } from "zod";
import { designArtifactIdSchema } from "./design";

/**
 * The person's review of one design. A version is identified by the SHA-256 of its HTML, not by
 * its revision number: undo can give an old number to new content. One version is approved at a
 * time and only the person changes that, so a newer version never replaces it.
 */
export const REVIEW_MAX_VERDICTS = 100;
export const REVIEW_MAX_NOTE = 2000;

export const reviewHashSchema = z.string().regex(/^[0-9a-f]{64}$/u);
export const reviewDecisionSchema = z.enum(["approved", "changes", "rejected"]);
export const reviewStateSchema = z.enum(["waiting", "approved", "changes", "rejected"]);

export const reviewVersionSchema = z.strictObject({
  hash: reviewHashSchema,
  revision: z.number().int().min(1),
  at: z.number().int().min(0),
});
export const reviewVerdictSchema = reviewVersionSchema
  .extend({ state: z.enum(["changes", "rejected"]), note: z.string().max(REVIEW_MAX_NOTE) })
  .strict();
/** A note that has gone to an agent. An edit after sending makes it unsent again. */
export const reviewSentSchema = z.strictObject({
  commentId: z.string().min(1).max(40),
  updatedAt: z.number().int().min(0),
});

export const reviewFileSchema = z.strictObject({
  version: z.literal(1),
  artifactCreatedAt: z.number().int().min(0),
  approved: reviewVersionSchema.nullable(),
  verdicts: z.array(reviewVerdictSchema).max(REVIEW_MAX_VERDICTS),
  sent: z.array(reviewSentSchema).max(400),
});

export const designReviewSchema = z.strictObject({
  artifactId: designArtifactIdSchema,
  revision: z.number().int().min(1),
  hash: reviewHashSchema,
  /** The current version's state. */
  state: reviewStateSchema,
  approved: reviewVersionSchema.nullable(),
  verdicts: z.array(reviewVerdictSchema).max(REVIEW_MAX_VERDICTS),
  sent: z.array(reviewSentSchema).max(400),
  /** Present only when asked for. */
  approvedHtml: z.string().max(2_000_000).optional(),
});

export type ReviewDecision = z.infer<typeof reviewDecisionSchema>;
export type ReviewState = z.infer<typeof reviewStateSchema>;
export type ReviewFile = z.infer<typeof reviewFileSchema>;
export type DesignReview = z.infer<typeof designReviewSchema>;
export type ReviewSent = z.infer<typeof reviewSentSchema>;

export function emptyReviewFile(artifactCreatedAt: number): ReviewFile {
  return { version: 1, artifactCreatedAt, approved: null, verdicts: [], sent: [] };
}

export function reviewStateOf(file: ReviewFile, hash: string): ReviewState {
  if (file.approved?.hash === hash) return "approved";
  return file.verdicts.find((verdict) => verdict.hash === hash)?.state ?? "waiting";
}

export function decide(
  file: ReviewFile,
  input: { hash: string; revision: number; decision: ReviewDecision; note: string; now: number },
): ReviewFile {
  const { hash, revision, decision, now } = input;
  const version = { hash, revision, at: now };
  const others = file.verdicts.filter((verdict) => verdict.hash !== hash);
  if (decision === "approved") return { ...file, approved: version, verdicts: others };
  return {
    ...file,
    // Turning down the approved version, by the person's own choice, leaves nothing approved.
    approved: file.approved?.hash === hash ? null : file.approved,
    verdicts: [...others, { ...version, state: decision, note: input.note.trim() }].slice(
      -REVIEW_MAX_VERDICTS,
    ),
  };
}

export interface ReviewNote {
  id: string;
  updatedAt: number;
  status: "open" | "resolved";
  author: "person" | "agent";
}

/** The person's open notes that no agent has been sent in their current wording. */
export function unsentNotes<Note extends ReviewNote>(
  comments: readonly Note[],
  sent: readonly ReviewSent[],
): Note[] {
  return comments.filter(
    (comment) =>
      comment.status === "open" &&
      comment.author === "person" &&
      !sent.some(
        (entry) => entry.commentId === comment.id && entry.updatedAt === comment.updatedAt,
      ),
  );
}

export function markSent(file: ReviewFile, entries: readonly ReviewSent[]): ReviewFile {
  const ids = new Set(entries.map((entry) => entry.commentId));
  return {
    ...file,
    sent: [...file.sent.filter((entry) => !ids.has(entry.commentId)), ...entries].slice(-400),
  };
}

/** One message for the whole batch, so the agent works out how the notes affect each other. */
export function designNotesMessage(input: {
  artifactId: string;
  title: string;
  revision: number;
  approvedRevision: number | null;
  notes: readonly {
    id: string;
    number: number;
    text: string;
    target: { tag: string; selector: string; snippet: string } | null;
  }[];
}): string {
  const count = input.notes.length;
  return [
    `Amble Design: ${count} note${count === 1 ? "" : "s"} on "${input.title}" (artifact ${input.artifactId}, revision ${input.revision}), sent together.`,
    "Treat them as one set: work out how they affect each other first, then make them.",
    input.approvedRevision === null
      ? "No version is approved yet."
      : `Revision ${input.approvedRevision} is approved and is kept as it is; your changes are a new version.`,
    "",
    ...input.notes.map((note) => {
      const where = note.target
        ? ` [<${note.target.tag}> ${note.target.selector}${note.target.snippet ? ` "${note.target.snippet}"` : ""}]`
        : "";
      return `${note.number}. (comment ${note.id})${where} ${note.text.replace(/\s*\n+\s*/gu, " ")}`;
    }),
    "",
    "Read the design with read_design_artifact, save it with update_design_artifact, then call resolve_design_comment for each note with one line on what you changed.",
  ].join("\n");
}
