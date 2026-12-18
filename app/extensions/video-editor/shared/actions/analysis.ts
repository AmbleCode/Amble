import { defineRpc } from "@amble/plugin";
import { z } from "zod";
import { ANALYSIS_KINDS, BEAT_RANGES, SILENCE_RANGES } from "../analysis";
import { videoAssetSchema, videoClipSchema } from "../editor";
import { MAX_MARKERS } from "../features/markers";
import { MAX_SILENCE_SPANS, silenceSpanSchema } from "../features/silence-ops";
import { MAX_SUBTITLE_CUES } from "../features/subtitles";
import { scopeSchema } from "./scope";

// Captions, silence and beat detection started from chat. Detection needs decoded audio, so
// the open editor panel runs it (claim, heartbeat, complete and fail are the panel's private
// calls). Jobs live in memory: they add nothing to the stored project.

const between = (range: readonly [number, number]) => z.number().min(range[0]).max(range[1]);
const jobId = z.string().min(1).max(64);
const rendererId = z.string().min(8).max(64);
const revision = z.number().int().min(1);
const phase = z.enum(["loading", "decoding", "recognising", "analysing"]);

export const analysisSettingsSchema = z
  .strictObject({
    thresholdDb: between(SILENCE_RANGES.thresholdDb).optional(),
    minSeconds: between(SILENCE_RANGES.minSeconds).optional(),
    paddingSeconds: between(SILENCE_RANGES.paddingSeconds).optional(),
    sensitivity: between(BEAT_RANGES.sensitivity).optional(),
    minGapSeconds: between(BEAT_RANGES.minGapSeconds).optional(),
  })
  .strict();
export type AnalysisSettings = z.infer<typeof analysisSettingsSchema>;

export const analysisResultSchema = z
  .strictObject({
    /** Silent spans in absolute timeline seconds. */
    silences: z
      .array(silenceSpanSchema)
      .max(MAX_SILENCE_SPANS * 20)
      .optional(),
    cues: z
      .array(
        z
          .strictObject({
            start: z.number().min(0),
            end: z.number().min(0),
            text: z.string().min(1).max(2_000),
          })
          .strict(),
      )
      .max(MAX_SUBTITLE_CUES)
      .optional(),
    /** Beat times in absolute timeline seconds. */
    beats: z.array(z.number().min(0)).max(MAX_MARKERS).optional(),
  })
  .strict();
export type AnalysisResult = z.infer<typeof analysisResultSchema>;

export const analysisJobSchema = z
  .strictObject({
    id: jobId,
    kind: z.enum(ANALYSIS_KINDS),
    clipId: z.string().min(1).max(64),
    videoProjectId: z.string().min(1).max(64),
    status: z.enum(["queued", "running", "completed", "failed", "cancelled"]),
    phase: phase.nullable(),
    progress: z.number().min(0).max(1).nullable(),
    settings: analysisSettingsSchema,
    createdAt: z.string(),
    updatedAt: z.string(),
    error: z.string().max(200).nullable(),
    /** Plain statement of where the job stands and what to do next. */
    message: z.string().max(300),
    /** Whether an editor panel able to run this job asked for work just now. */
    editorOpen: z.boolean(),
    /** How many spans, cues or beats were found; null until completed. */
    found: z.number().int().min(0).nullable(),
    /** The project revision the result was applied as, if it was. */
    appliedRevision: revision.nullable(),
  })
  .strict();
export type AnalysisJob = z.infer<typeof analysisJobSchema>;

export const startVideoAnalysis = defineRpc({
  name: "start_video_analysis",
  input: scopeSchema
    .extend({
      expectedRevision: revision,
      clipId: z.string().min(1).max(64),
      kind: z.enum(ANALYSIS_KINDS),
      ...analysisSettingsSchema.shape,
    })
    .strict(),
  output: z.strictObject({ job: analysisJobSchema }).strict(),
  agent: {
    title: "Detect captions, silence or beats",
    description:
      "Start detection on one video or audio clip: kind captions (local speech recognition, English; the person must first download the model in the editor's Captions tool), silence (optional thresholdDb, minSeconds, paddingSeconds) or beats (optional sensitivity 0-1, minGapSeconds). Supply the revision from get_video_editor. Nothing is edited or uploaded. It runs in the open Video editor panel (desktop or browser app): if job.editorOpen is false the job stays queued for 30 minutes, so tell the person to open the panel. Poll get_video_analysis until completed, then apply_video_analysis. An identical job already waiting or running is returned instead of starting another.",
  },
});

export const getVideoAnalysis = defineRpc({
  name: "get_video_analysis",
  input: scopeSchema.extend({ jobId: jobId.optional() }).strict(),
  output: z
    .strictObject({
      jobs: z.array(analysisJobSchema),
      /** Present when jobId was given and the job completed. */
      result: analysisResultSchema.nullable(),
    })
    .strict(),
  agent: {
    title: "Check detection progress",
    description:
      "Read detection jobs (captions, silence, beats): status, phase, progress, whether an editor panel is open, and a message saying what to do next. Give jobId to also get the result of a completed job (silent spans, caption cues or beat times in timeline seconds). Jobs are kept in memory: after the add-on or the computer restarts, start again.",
  },
});

export const cancelVideoAnalysis = defineRpc({
  name: "cancel_video_analysis",
  input: scopeSchema.extend({ jobId }).strict(),
  output: z.strictObject({ job: analysisJobSchema }).strict(),
  agent: {
    title: "Cancel a detection job",
    description: "Cancel a queued or running captions, silence or beat detection job.",
  },
});

export const applyVideoAnalysis = defineRpc({
  name: "apply_video_analysis",
  input: scopeSchema
    .extend({
      jobId,
      expectedRevision: revision,
      /** Zero-based positions in the result to leave out. */
      exclude: z
        .array(z.number().int().min(0))
        .max(MAX_SILENCE_SPANS * 20)
        .optional(),
      /** Silence only: close the gaps (default true). */
      ripple: z.boolean().optional(),
    })
    .strict(),
  output: z
    .strictObject({ revision, applied: z.number().int().min(0), job: analysisJobSchema })
    .strict(),
  agent: {
    title: "Apply a detection result",
    description:
      "Apply a completed detection job as one undoable edit shared with the editor: silence removes the found spans (ripple default true), captions adds the cues, beats adds a marker on each beat. Supply the current revision from get_video_editor; exclude lists zero-based result positions to skip. Refused if the clip changed since detection (run it again). Captions already on the timeline are not added twice.",
  },
});

export const claimVideoAnalysis = defineRpc({
  name: "claim_video_analysis",
  input: scopeSchema.extend({ rendererId }).strict(),
  output: z
    .strictObject({
      work: z
        .strictObject({
          jobId,
          kind: z.enum(ANALYSIS_KINDS),
          /** From the server's copy of the project, so a panel behind it cannot analyse an old clip. */
          clip: videoClipSchema,
          asset: videoAssetSchema,
          settings: analysisSettingsSchema,
        })
        .strict()
        .nullable(),
    })
    .strict(),
});

export const heartbeatVideoAnalysis = defineRpc({
  name: "heartbeat_video_analysis",
  input: scopeSchema
    .extend({ jobId, rendererId, phase, progress: z.number().min(0).max(1).nullable() })
    .strict(),
  output: z.strictObject({ running: z.boolean() }).strict(),
});

export const completeVideoAnalysis = defineRpc({
  name: "complete_video_analysis",
  input: scopeSchema.extend({ jobId, rendererId, result: analysisResultSchema }).strict(),
  output: z.strictObject({ accepted: z.boolean() }).strict(),
});

export const failVideoAnalysis = defineRpc({
  name: "fail_video_analysis",
  input: scopeSchema.extend({ jobId, rendererId, error: z.string().min(1).max(200) }).strict(),
  output: z.strictObject({ accepted: z.boolean() }).strict(),
});
