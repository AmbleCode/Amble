import { defineRpc } from "@amble/plugin";
import { z } from "zod";
import {
  REVIEW_MAX_RESOLUTION,
  REVIEW_MAX_TEXT,
  noteAnchorFields,
  noteTextSchema,
  reviewDecisionSchema,
  reviewSchema,
} from "../review";
import { exportJobViewSchema } from "../editor";
import { scopeSchema } from "./scope";

const output = z
  .strictObject({ review: reviewSchema, approvedExport: exportJobViewSchema.nullable() })
  .strict();
const noteId = z.string().min(1).max(16);
const jobId = z.string().min(1).max(64);

export const getVideoReview = defineRpc({
  name: "get_video_review",
  input: scopeSchema,
  output,
  agent: {
    title: "Read the video review",
    description:
      "Read what the person decided about this video project's finished exports: the approved export if any, exports with changes requested or rejected, and every note with its moment or range in seconds on that export. Only the person approves. A new export never replaces the approved one.",
  },
});

export const resolveVideoNote = defineRpc({
  name: "resolve_video_note",
  input: scopeSchema.extend({ noteId, resolution: z.string().max(REVIEW_MAX_RESOLUTION) }).strict(),
  output,
  agent: {
    title: "Resolve a video note",
    description:
      "Mark one review note handled after you made the change, with one line on what changed. It does not edit or export the video.",
  },
});

// Panel-only from here: writing notes and deciding are the person's.
export const addVideoNote = defineRpc({
  name: "add_video_note",
  input: scopeSchema.extend({ jobId, text: noteTextSchema, ...noteAnchorFields }).strict(),
  output,
});

export const updateVideoNote = defineRpc({
  name: "update_video_note",
  input: scopeSchema.extend({ noteId, text: noteTextSchema }).strict(),
  output,
});

export const removeVideoNote = defineRpc({
  name: "remove_video_note",
  input: scopeSchema.extend({ noteId }).strict(),
  output,
});

export const decideVideoVersion = defineRpc({
  name: "decide_video_version",
  input: scopeSchema
    .extend({
      jobId,
      decision: reviewDecisionSchema,
      note: z.string().max(REVIEW_MAX_TEXT),
      ...noteAnchorFields,
    })
    .strict(),
  output,
});

export const markVideoNotesSent = defineRpc({
  name: "mark_video_notes_sent",
  input: scopeSchema
    .extend({
      notes: z
        .array(z.strictObject({ noteId, updatedAt: z.number().int().min(0) }))
        .min(1)
        .max(200),
    })
    .strict(),
  output,
});
