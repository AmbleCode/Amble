import { defineRpc } from "@amble/plugin";
import { z } from "zod";
import { designArtifactIdSchema, designStateSchema } from "../design";
import {
  REVIEW_MAX_NOTE,
  designReviewSchema,
  reviewDecisionSchema,
  reviewHashSchema,
  reviewSentSchema,
} from "../review";
import { designScopeSchema, expectedRevision } from "./scope";

const artifactScope = designScopeSchema.extend({ artifactId: designArtifactIdSchema }).strict();

export const getDesignReview = defineRpc({
  name: "get_design_review",
  input: artifactScope.extend({ includeApprovedHtml: z.boolean().optional() }).strict(),
  output: designReviewSchema,
  agent: {
    title: "Read a design's review",
    description:
      "Read what the person decided about one design: the current version's state (waiting, approved, changes, rejected), the approved version if any, and earlier requests for changes or rejections with their reasons. Only the person approves. Editing a design never replaces the approved version; pass includeApprovedHtml to read it.",
  },
});

// Panel-only from here: approving, asking for changes and rejecting are the person's.
export const decideDesignReview = defineRpc({
  name: "decide_design_review",
  input: artifactScope
    .extend({
      hash: reviewHashSchema,
      decision: reviewDecisionSchema,
      note: z.string().max(REVIEW_MAX_NOTE).optional(),
    })
    .strict(),
  output: designReviewSchema,
});

export const markDesignNotesSent = defineRpc({
  name: "mark_design_notes_sent",
  input: artifactScope.extend({ notes: z.array(reviewSentSchema).min(1).max(200) }).strict(),
  output: designReviewSchema,
});

export const restoreApprovedDesign = defineRpc({
  name: "restore_approved_design",
  input: artifactScope.extend({ expectedRevision }).strict(),
  output: designStateSchema,
});

export const reviewOperationNames = [getDesignReview.name] as const;

/** Panel-only review decisions. Not advertised to agents. */
export const reviewPanelOperationNames = [
  decideDesignReview.name,
  markDesignNotesSent.name,
  restoreApprovedDesign.name,
] as const;
