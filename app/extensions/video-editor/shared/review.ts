/*
 * The review states, the moment and range notes, and the batched send are adapted from Conduit's
 * desktop client, src/main/studio/production.ts (approveAsset, declineAsset, addChange, submit,
 * deliver) and src/renderer/src/studio/Shelf.tsx at cc86cae54b124c5a0247ee65d67c8853e690e04e.
 * Copyright (c) 2026 Eric. MIT licence: see LICENSE-conduit-desktop.
 */
import { z } from "zod";

/**
 * The person's review of the finished exports of one video project. Each completed export is a
 * version. One version is approved at a time and only the person changes that: a newer export
 * waits for its own review, and the approved export is never pruned.
 */
export const REVIEW_MAX_NOTES = 200;
export const REVIEW_MAX_TEXT = 2000;
export const REVIEW_MAX_RESOLUTION = 500;

const jobId = z.string().min(1).max(64);
const stamp = z.number().int().min(0);
const seconds = z.number().finite().min(0).max(3_600);

export const reviewDecisionSchema = z.enum(["approved", "changes", "rejected"]);
export const reviewStateSchema = z.enum(["waiting", "approved", "changes", "rejected"]);
export const noteTextSchema = z.string().min(1).max(REVIEW_MAX_TEXT);
/** A moment (`start`), a range (`start` to `end`), or the whole version (both null). */
export const noteAnchorFields = {
  start: seconds.nullable(),
  end: seconds.nullable(),
};

export const reviewNoteSchema = z.strictObject({
  id: z.string().regex(/^n\d{1,8}$/u),
  number: z.number().int().min(1),
  jobId,
  text: noteTextSchema,
  ...noteAnchorFields,
  status: z.enum(["draft", "sent", "resolved"]),
  createdAt: stamp,
  updatedAt: stamp,
  resolution: z.string().max(REVIEW_MAX_RESOLUTION).nullable(),
});

export const reviewSchema = z.strictObject({
  version: z.literal(1),
  approved: z.strictObject({ jobId, at: stamp }).nullable(),
  verdicts: z
    .array(z.strictObject({ jobId, state: z.enum(["changes", "rejected"]), at: stamp }))
    .max(100),
  notes: z.array(reviewNoteSchema).max(REVIEW_MAX_NOTES),
  nextNumber: z.number().int().min(1),
});

export type ReviewDecision = z.infer<typeof reviewDecisionSchema>;
export type ReviewState = z.infer<typeof reviewStateSchema>;
export type ReviewNote = z.infer<typeof reviewNoteSchema>;
export type VideoReview = z.infer<typeof reviewSchema>;
export interface NoteAnchor {
  start: number | null;
  end: number | null;
}

export function emptyReview(): VideoReview {
  return { version: 1, approved: null, verdicts: [], notes: [], nextNumber: 1 };
}

export function reviewStateOf(review: VideoReview, id: string): ReviewState {
  if (review.approved?.jobId === id) return "approved";
  return review.verdicts.find((verdict) => verdict.jobId === id)?.state ?? "waiting";
}

function findNote(review: VideoReview, id: string): ReviewNote {
  const note = review.notes.find((candidate) => candidate.id === id);
  if (!note) throw new Error("VIDEO_EDITOR_NOTE_NOT_FOUND");
  return note;
}

function replaceNote(review: VideoReview, next: ReviewNote): VideoReview {
  return { ...review, notes: review.notes.map((note) => (note.id === next.id ? next : note)) };
}

export function addNote(
  review: VideoReview,
  input: { jobId: string; text: string; duration: number; now: number } & NoteAnchor,
): VideoReview {
  const text = input.text.trim();
  if (!text) throw new Error("VIDEO_EDITOR_NOTE_EMPTY");
  const { start, end, duration } = input;
  if (end !== null && (start === null || end <= start)) throw new Error("VIDEO_EDITOR_NOTE_RANGE");
  // A player reports times a little past the measured length.
  if ((start ?? 0) > duration + 0.5 || (end ?? 0) > duration + 0.5)
    throw new Error("VIDEO_EDITOR_NOTE_RANGE");
  let notes = review.notes;
  if (notes.length >= REVIEW_MAX_NOTES) {
    const oldest = notes.findIndex((note) => note.status === "resolved");
    if (oldest < 0) throw new Error("VIDEO_EDITOR_NOTE_LIMIT");
    notes = notes.filter((_note, index) => index !== oldest);
  }
  const note: ReviewNote = {
    id: `n${review.nextNumber}`,
    number: review.nextNumber,
    jobId: input.jobId,
    text,
    start,
    end,
    status: "draft",
    createdAt: input.now,
    updatedAt: input.now,
    resolution: null,
  };
  return { ...review, notes: [...notes, note], nextNumber: review.nextNumber + 1 };
}

/** Rewording a sent note puts it back in the queue. */
export function editNote(
  review: VideoReview,
  input: { noteId: string; text: string; now: number },
): VideoReview {
  const text = input.text.trim();
  if (!text) throw new Error("VIDEO_EDITOR_NOTE_EMPTY");
  const note = findNote(review, input.noteId);
  return replaceNote(review, { ...note, text, status: "draft", updatedAt: input.now });
}

export function removeNote(review: VideoReview, noteId: string): VideoReview {
  findNote(review, noteId);
  return { ...review, notes: review.notes.filter((note) => note.id !== noteId) };
}

export function resolveNote(
  review: VideoReview,
  input: { noteId: string; resolution: string; now: number },
): VideoReview {
  const note = findNote(review, input.noteId);
  return replaceNote(review, {
    ...note,
    status: "resolved",
    resolution: input.resolution.trim() || null,
    updatedAt: input.now,
  });
}

/** Only a note still worded as it was sent is marked: one edited meanwhile stays queued. */
export function markSent(
  review: VideoReview,
  sent: readonly { noteId: string; updatedAt: number }[],
): VideoReview {
  return {
    ...review,
    notes: review.notes.map((note) =>
      note.status === "draft" &&
      sent.some((entry) => entry.noteId === note.id && entry.updatedAt === note.updatedAt)
        ? { ...note, status: "sent" }
        : note,
    ),
  };
}

export function decide(
  review: VideoReview,
  input: {
    jobId: string;
    decision: ReviewDecision;
    note: string;
    duration: number;
    now: number;
  } & NoteAnchor,
): VideoReview {
  const { decision, now } = input;
  const others = review.verdicts.filter((verdict) => verdict.jobId !== input.jobId);
  if (decision === "approved") {
    return { ...review, approved: { jobId: input.jobId, at: now }, verdicts: others };
  }
  const reason = input.note.trim();
  if (decision === "changes" && !reason) throw new Error("VIDEO_EDITOR_NOTE_EMPTY");
  let text = reason;
  if (decision === "rejected") {
    text = reason ? `Rejected: ${reason}` : "Rejected: not this one.";
  }
  const noted = addNote(review, { ...input, text: text.slice(0, REVIEW_MAX_TEXT) });
  return {
    ...noted,
    // Turning down the approved version, by the person's own choice, leaves nothing approved.
    approved: review.approved?.jobId === input.jobId ? null : review.approved,
    verdicts: [...others, { jobId: input.jobId, state: decision, at: now }].slice(-100),
  };
}

export function timecode(value: number): string {
  const tenths = Math.round(value * 10);
  const minutes = Math.floor(tenths / 600);
  return `${minutes}:${((tenths - minutes * 600) / 10).toFixed(1).padStart(4, "0")}`;
}

export function anchorLabel({ start, end }: NoteAnchor): string {
  if (start === null) return "Whole video";
  return end === null ? timecode(start) : `${timecode(start)} to ${timecode(end)}`;
}

export function draftNotes(review: VideoReview): ReviewNote[] {
  return review.notes.filter((note) => note.status === "draft");
}

/** One message for the whole batch, so the agent works out how the notes affect each other. */
export function videoNotesMessage(input: {
  title: string;
  videoProjectId: string | null;
  approved: { jobId: string; revision: number } | null;
  notes: readonly ReviewNote[];
  revisionOf(jobId: string): number | null;
}): string {
  const count = input.notes.length;
  const project = input.videoProjectId ? ` (video project ${input.videoProjectId})` : "";
  return [
    `Amble video editor: ${count} note${count === 1 ? "" : "s"} on "${input.title}"${project}, sent together.`,
    "Treat them as one set: work out how they affect each other first, then make them.",
    input.approved
      ? `The export of revision ${input.approved.revision} (${input.approved.jobId}) is approved and is kept as it is; your changes go into a new export.`
      : "No export is approved yet.",
    "",
    ...input.notes.map((note) => {
      const revision = input.revisionOf(note.jobId);
      const where = `export ${note.jobId}${revision === null ? "" : ` of revision ${revision}`}`;
      return `${note.number}. (note ${note.id}, ${where}, ${anchorLabel(note)}) ${note.text.replace(/\s*\n+\s*/gu, " ")}`;
    }),
    "",
    "Read the project with get_video_editor and edit it with apply_video_edit. Call resolve_video_note for each note with one line on what you changed, then start_video_export so the new version can be reviewed.",
  ].join("\n");
}
