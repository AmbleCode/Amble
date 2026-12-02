import { z } from "zod";
import { LOCAL_PUBLISH_CODES } from "./errors.js";
import { PreviewTargetSchema } from "./preview-target.js";

export { LOCAL_PUBLISH_CODES } from "./errors.js";
export type LocalPublishCode = (typeof LOCAL_PUBLISH_CODES)[keyof typeof LOCAL_PUBLISH_CODES];
export const LocalPublishCodeSchema = z.enum(LOCAL_PUBLISH_CODES);
export const LOCAL_PUBLISH_DOWNLOAD_CHUNK_BYTES = 32768;
export const LOCAL_PUBLISH_DOWNLOAD_MAX_FILES = 256;
export const LOCAL_PUBLISH_DOWNLOAD_MAX_BYTES = 512 * 1024 * 1024;

const Messages: Record<LocalPublishCode, string> = {
  LOCAL_PUBLISH_UNAVAILABLE:
    "Local publishing is unavailable. Reconnect to the host and check again.",
  LOCAL_PUBLISH_INVALID_CONFIG:
    "These build settings are invalid. Review the fields and save again.",
  LOCAL_PUBLISH_STALE_CONFIG:
    "Build settings changed. Review the saved settings before saving your edits.",
  LOCAL_PUBLISH_SCOPE_DENIED:
    "This app's approved project is unavailable or changed. Review its project and save the settings again.",
  LOCAL_PUBLISH_AUTOMATION_DENIED:
    "This project does not allow automated commands. Review project setup before building.",
  LOCAL_PUBLISH_CAPACITY:
    "Local publishing reached a storage or resource limit. Review the retained builds on the host.",
  LOCAL_PUBLISH_BUSY: "Another local build is running. Try again when it finishes.",
  LOCAL_PUBLISH_BUILD_FAILED: "The build failed. Check the project's build command and try again.",
  LOCAL_PUBLISH_BUILD_TIMEOUT:
    "The build exceeded its time limit. Check the project's build command before trying again.",
  LOCAL_PUBLISH_BUILD_CANCELED: "The build stopped. Start another build when you are ready.",
  LOCAL_PUBLISH_OUTPUT_DENIED:
    "The build output contains an unsupported or private file. Review the output folder.",
  LOCAL_PUBLISH_OUTPUT_CHANGED:
    "Build files changed during verification. Build again from stable output.",
  LOCAL_PUBLISH_OUTPUT_MISSING:
    "The expected build output is missing. Check the build command and output folder.",
  LOCAL_PUBLISH_START_FAILED: "The built app could not start. Review its production start command.",
  LOCAL_PUBLISH_HEALTH_FAILED:
    "The built app did not pass its availability check. Review its server and health path.",
  LOCAL_PUBLISH_SAVE_FAILED:
    "Build settings or release state could not be saved. Check the host and try again.",
  LOCAL_PUBLISH_STOPPED: "This app is stopped. Its owner can start the retained build.",
  LOCAL_PUBLISH_RELEASE_MISSING: "That build or file is unavailable. Refresh the build list.",
  LOCAL_PUBLISH_INTERRUPTED:
    "The host stopped before the build finished. Start another build when it is ready.",
};
export function localPublishMessage(code: LocalPublishCode): string {
  return Messages[code];
}

const Id = z.string().min(1).max(200);
const AppId = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/);
const ReleaseId = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const Fingerprint = z.string().regex(/^[a-f0-9]{64}$/);
const SafeInteger = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const Timestamp = z.string().datetime().max(50);
const withoutNul = (value: string) => !value.includes("\0");
const RelativePath = z
  .string()
  .min(1)
  .max(512)
  .regex(
    /^(?!.*(?:^|\/)(?:\.{1,2}|\.git|\.amble|\.lyre|\.paseo|\.env[^/]*)(?:\/|$))[^/\\:\r\n]+(?:\/[^/\\:\r\n]+)*$/,
  )
  .refine(withoutNul);

export const LocalPublishCommandSchema = z
  .object({
    command: z
      .string()
      .min(1)
      .max(512)
      .regex(/^[^\r\n]+$/)
      .refine(withoutNul),
    args: z
      .array(
        z
          .string()
          .max(2048)
          .regex(/^[^\r\n]*$/)
          .refine(withoutNul),
      )
      .max(64),
  })
  .strict();
export type LocalPublishCommand = z.infer<typeof LocalPublishCommandSchema>;
export const LocalPublishCadenceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("manual") }).strict(),
  z.object({ kind: z.literal("interval"), minutes: z.number().int().min(5).max(10080) }).strict(),
]);
export type LocalPublishCadence = z.infer<typeof LocalPublishCadenceSchema>;
export const LocalPublishModeSchema = z.enum(["static", "server", "files"]);
export type LocalPublishMode = z.infer<typeof LocalPublishModeSchema>;
const Configuration = {
  appId: AppId,
  name: z
    .string()
    .min(1)
    .max(100)
    .regex(/^\S(?:[^\r\n]*\S)?$/)
    .refine(withoutNul),
  outputDirectory: RelativePath,
  buildCommand: LocalPublishCommandSchema.optional(),
  cadence: LocalPublishCadenceSchema,
};
export const LocalPublishConfigurationSchema = z.discriminatedUnion("mode", [
  z
    .object({ ...Configuration, mode: z.literal("static"), spaFallback: z.boolean().optional() })
    .strict(),
  z
    .object({
      ...Configuration,
      mode: z.literal("server"),
      startCommand: LocalPublishCommandSchema,
      healthPath: z
        .string()
        .min(1)
        .max(512)
        .regex(/^\/(?!\/)[^\\\r\n#]*$/)
        .refine(withoutNul)
        .optional(),
    })
    .strict(),
  z.object({ ...Configuration, mode: z.literal("files") }).strict(),
]);
export type LocalPublishConfiguration = z.infer<typeof LocalPublishConfigurationSchema>;

const Scope = { workspaceId: Id };
const App = { ...Scope, appId: AppId };
const Inspect = z
  .object({ operation: z.literal("inspect"), ...Scope, appId: AppId.optional() })
  .strict();
const Configure = z
  .object({
    operation: z.literal("configure"),
    ...Scope,
    expectedRevision: SafeInteger,
    config: LocalPublishConfigurationSchema,
  })
  .strict();
const Build = z.object({ operation: z.enum(["build", "start", "stop"]), ...App }).strict();
const Remove = z
  .object({ operation: z.literal("remove"), ...App, expectedRevision: SafeInteger })
  .strict();
const Rollback = z
  .object({ operation: z.literal("rollback"), ...App, releaseId: ReleaseId })
  .strict();
const Files = z
  .object({ operation: z.literal("download-files"), ...App, releaseId: ReleaseId.optional() })
  .strict();
const Chunk = z
  .object({
    operation: z.literal("download-chunk"),
    ...App,
    releaseId: ReleaseId,
    fileId: Fingerprint,
    offset: SafeInteger,
    length: z.number().int().min(1).max(LOCAL_PUBLISH_DOWNLOAD_CHUNK_BYTES),
  })
  .strict();
export const LocalPublishOperationSchema = z.discriminatedUnion("operation", [
  Inspect,
  Configure,
  Build,
  Remove,
  Rollback,
  Files,
  Chunk,
]);
export type LocalPublishOperation = z.infer<typeof LocalPublishOperationSchema>;
const Wire = { type: z.literal("publish.local.request"), requestId: Id };
export const LocalPublishRequestSchema = z.discriminatedUnion("operation", [
  Inspect.extend(Wire),
  Configure.extend(Wire),
  Build.extend(Wire),
  Remove.extend(Wire),
  Rollback.extend(Wire),
  Files.extend(Wire),
  Chunk.extend(Wire),
]);
export type LocalPublishRequest = z.infer<typeof LocalPublishRequestSchema>;

export const LocalPublishReleaseSchema = z
  .object({
    releaseId: ReleaseId,
    createdAt: Timestamp,
    mode: LocalPublishModeSchema,
    fileCount: z.number().int().min(1).max(20000),
    totalBytes: SafeInteger.max(1024 * 1024 * 1024),
  })
  .strict();
export type LocalPublishRelease = z.infer<typeof LocalPublishReleaseSchema>;
export const LocalPublishAttemptSchema = z
  .object({
    runId: ReleaseId,
    startedAt: Timestamp,
    finishedAt: Timestamp.optional(),
    status: z.enum(["building", "succeeded", "failed", "canceled"]),
    code: LocalPublishCodeSchema.optional(),
  })
  .strict();
export type LocalPublishAttempt = z.infer<typeof LocalPublishAttemptSchema>;
export const LocalPublishServingSchema = z
  .object({
    state: z.enum(["stopped", "starting", "running", "failed"]),
    releaseId: ReleaseId.optional(),
    startedAt: Timestamp.optional(),
    code: LocalPublishCodeSchema.optional(),
  })
  .strict();
export type LocalPublishServing = z.infer<typeof LocalPublishServingSchema>;
export const LocalPublishAppSnapshotSchema = z
  .object({
    config: LocalPublishConfigurationSchema,
    revision: SafeInteger,
    target: PreviewTargetSchema,
    currentReleaseId: ReleaseId.nullable(),
    history: z.array(LocalPublishReleaseSchema).max(5),
    lastBuild: LocalPublishAttemptSchema.nullable(),
    serving: LocalPublishServingSchema,
    automaticBuildsPaused: z.boolean(),
    nextBuildAt: Timestamp.nullable(),
  })
  .strict();
export type LocalPublishAppSnapshot = z.infer<typeof LocalPublishAppSnapshotSchema>;
export const LocalPublishRecipeSuggestionSchema = z
  .object({
    id: Id,
    name: z.string().min(1).max(100),
    mode: LocalPublishModeSchema,
    outputDirectory: RelativePath,
    buildCommand: LocalPublishCommandSchema.optional(),
    explanation: z.string().min(1).max(1000),
  })
  .strict();
export type LocalPublishRecipeSuggestion = z.infer<typeof LocalPublishRecipeSuggestionSchema>;
export const LocalPublishSnapshotSchema = z
  .object({
    workspaceId: Id,
    revision: SafeInteger,
    apps: z.array(LocalPublishAppSnapshotSchema).max(8),
    suggestions: z.array(LocalPublishRecipeSuggestionSchema).max(32),
  })
  .strict();
export type LocalPublishSnapshot = z.infer<typeof LocalPublishSnapshotSchema>;
export const LocalPublishDownloadFileSchema = z
  .object({
    fileId: Fingerprint,
    name: RelativePath,
    size: SafeInteger.max(LOCAL_PUBLISH_DOWNLOAD_MAX_BYTES),
    sha256: Fingerprint,
  })
  .strict();
export type LocalPublishDownloadFile = z.infer<typeof LocalPublishDownloadFileSchema>;
export const LocalPublishDownloadChunkSchema = z
  .object({
    fileId: Fingerprint,
    releaseId: ReleaseId,
    offset: SafeInteger,
    totalBytes: SafeInteger.max(LOCAL_PUBLISH_DOWNLOAD_MAX_BYTES),
    dataBase64: z
      .string()
      .max(4 * Math.ceil(LOCAL_PUBLISH_DOWNLOAD_CHUNK_BYTES / 3))
      .regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/),
  })
  .strict();
export type LocalPublishDownloadChunk = z.infer<typeof LocalPublishDownloadChunkSchema>;
export const LocalPublishResultSchema = z
  .object({
    snapshot: LocalPublishSnapshotSchema,
    acceptedRunId: ReleaseId.optional(),
    files: z.array(LocalPublishDownloadFileSchema).max(LOCAL_PUBLISH_DOWNLOAD_MAX_FILES).optional(),
    chunk: LocalPublishDownloadChunkSchema.optional(),
  })
  .strict();
export type LocalPublishResult = z.infer<typeof LocalPublishResultSchema>;
export const LocalPublishResponseSchema = z
  .object({
    type: z.literal("publish.local.response"),
    payload: LocalPublishResultSchema.extend({
      requestId: Id,
      workspaceId: Id,
      operation: z.enum([
        "inspect",
        "configure",
        "build",
        "start",
        "stop",
        "remove",
        "rollback",
        "download-files",
        "download-chunk",
      ]),
    }),
  })
  .strict();
export type LocalPublishResponse = z.infer<typeof LocalPublishResponseSchema>;
