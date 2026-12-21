import { z } from "zod";

const boundedId = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/);
const boundedText = z.string().min(1).max(256);
const workspaceId = boundedId;
const targetId = boundedId;
const variant = z
  .string()
  .min(1)
  .max(128)
  .regex(/^(?:debug|[A-Za-z][A-Za-z0-9_]*Debug)$/u);
const platform = z.enum(["android", "ios"]);
const previewPlatform = z.enum(["android", "ios", "watchos", "wearos"]);
const digest = z.string().regex(/^[a-f0-9]{64}$/u);
export const NativeToolAcceptanceSchema = z
  .object({
    artifactId: boundedText,
    version: boundedText,
    sourceUrl: z.string().url().max(2048),
    sha256: digest,
    licenseTextDigest: digest,
    accepted: z.boolean(),
  })
  .strict();
export const NativeToolSetupSchema = z
  .object({
    artifactId: boundedText,
    version: boundedText,
    sourceUrl: z.string().url().max(2048),
    sha256: digest,
    licenseTextDigest: digest,
    licenseText: z.string().min(1).max(65536),
    bytes: z
      .number()
      .int()
      .positive()
      .max(512 * 1024 * 1024),
    status: z.enum(["license-required", "available", "installed", "downloading", "failed"]),
    packages: z
      .array(
        z
          .object({
            id: boundedText,
            revision: boundedText,
            licenseId: z.enum(["android-sdk-license", "android-sdk-arm-dbt-license"]),
            bytes: z
              .number()
              .int()
              .positive()
              .max(16 * 1024 * 1024 * 1024)
              .nullable(),
            state: z.enum(["installed", "missing", "acquisition-blocked", "unsupported"]),
            reason: z
              .enum([
                "sha256-unavailable",
                "artifact-review-required",
                "license-review-required",
                "host-unsupported",
                "architecture-unverified",
                "existing-install-conflict",
              ])
              .optional(),
            offer: z
              .object({
                artifactId: boundedText,
                version: boundedText,
                sourceUrl: z.string().url().max(2048),
                sha256: digest,
                licenseTextDigest: digest,
                licenseText: z.string().min(1).max(65536),
              })
              .strict()
              .optional(),
          })
          .strict(),
      )
      .max(8)
      .optional(),
    jdk: z
      .object({
        state: z.enum(["installed", "missing", "acquisition-blocked", "unsupported"]),
        reason: z.enum(["review-required", "host-unsupported", "artifact-conflict"]).optional(),
        offer: z
          .object({
            artifactId: boundedText,
            version: boundedText,
            sourceUrl: z.string().url().max(2048),
            sha256: digest,
            bytes: z
              .number()
              .int()
              .positive()
              .max(512 * 1024 * 1024),
            licenseText: z.string().min(1).max(65536),
            licenseTextDigest: digest,
            sourceAndNoticesUrl: z.string().url().max(2048),
          })
          .strict()
          .optional(),
      })
      .strict()
      .optional(),
    activePackageId: boundedText.optional(),
    downloadedBytes: z
      .number()
      .int()
      .nonnegative()
      .max(16 * 1024 * 1024 * 1024)
      .optional(),
    code: z
      .enum([
        "ANDROID_SETUP_UNAVAILABLE",
        "ANDROID_SETUP_LICENSE_REQUIRED",
        "ANDROID_SETUP_PATH_DENIED",
        "ANDROID_SETUP_CANCELLED",
        "ANDROID_SETUP_DISK_FULL",
      ])
      .optional(),
  })
  .strict();
export type NativeToolAcceptance = z.infer<typeof NativeToolAcceptanceSchema>;
export type NativeToolSetup = z.infer<typeof NativeToolSetupSchema>;

export const NativeProjectSetupSchema = z
  .object({
    kind: z.literal("expo"),
    cliReady: z.boolean(),
    platforms: z
      .array(
        z
          .object({
            platform,
            status: z.enum(["missing", "present", "unsupported"]),
          })
          .strict(),
      )
      .max(2),
  })
  .strict();
export const NativeProjectPreparationSchema = z
  .object({
    platform,
    phase: z.enum(["preparing", "completed", "failed", "cancelled"]),
    code: z
      .enum([
        "EXPO_SETUP_UNAVAILABLE",
        "EXPO_SETUP_PATH_DENIED",
        "EXPO_SETUP_EXISTS",
        "EXPO_SETUP_FAILED",
        "EXPO_SETUP_CANCELLED",
      ])
      .optional(),
  })
  .strict();
export type NativeProjectSetup = z.infer<typeof NativeProjectSetupSchema>;
export type NativeProjectPreparation = z.infer<typeof NativeProjectPreparationSchema>;

export const NativePreviewTargetSchema = z
  .object({
    id: targetId,
    platform: previewPlatform,
    viewOnly: z.boolean().optional(),
    label: boundedText,
    variants: z.array(boundedText).max(32),
    schemes: z.array(boundedText).max(32),
    framework: z.literal("flutter").optional(),
  })
  .strict();
export const NativePreviewRequirementSchema = z
  .object({
    id: boundedId,
    platform: previewPlatform.optional(),
    label: boundedText,
    status: z.enum(["ready", "missing", "unknown", "unsupported"]),
    detail: z.string().max(512),
  })
  .strict();
export const NativePreviewDeviceSchema = z
  .object({
    id: boundedId,
    platform,
    label: boundedText,
  })
  .strict();
export type NativePreviewDevice = z.infer<typeof NativePreviewDeviceSchema>;
export const NativePreviewPhaseSchema = z.enum([
  "preparing",
  "downloading",
  "building",
  "booting",
  "installing",
  "launching",
  "launched",
  "connected",
  "reconnecting",
  "stopped",
  "failed",
]);
export const NativePreviewDiagnosticCodeSchema = z.enum([
  "NATIVE_PREVIEW_FAILED",
  "NATIVE_PREVIEW_CLEANUP_FAILED",
  "ANDROID_INVALID_INPUT",
  "ANDROID_BUILD_FAILED",
  "ANDROID_METADATA_INVALID",
  "ANDROID_APK_NOT_FOUND",
  "ANDROID_PACKAGE_UNRESOLVED",
  "ANDROID_TARGET_DENIED",
  "ANDROID_DEVICE_FAILED",
  "ANDROID_PREVIEW_CANCELLED",
  "ANDROID_CLEANUP_FAILED",
  "ANDROID_PROVISION_INVALID",
  "ANDROID_PROVISION_UNSUPPORTED_HOST",
  "ANDROID_PROVISION_CANCELED",
  "ANDROID_PROVISION_FAILED",
  "ANDROID_PROVISION_CLEANUP_FAILED",
  "ANDROID_TARGET_INVALID",
  "ANDROID_TARGET_OCCUPIED",
  "ANDROID_TARGET_CANCELLED",
  "ANDROID_TARGET_START_FAILED",
  "ANDROID_TARGET_CLEANUP_FAILED",
  "NATIVE_IOS_UNSUPPORTED_HOST",
  "NATIVE_IOS_TARGET_INVALID",
  "NATIVE_IOS_BUILD_FAILED",
  "NATIVE_IOS_INSTALL_FAILED",
  "NATIVE_IOS_LAUNCH_FAILED",
  "NATIVE_IOS_CLEANUP_FAILED",
  "NATIVE_IOS_CANCELED",
  // Additive: only a client that advertises nativeWatchPreview can request a watch launch, so an
  // older client never receives this state.
  "NATIVE_IOS_WATCH_ONLY_REQUIRED",
  "IOS_CAPTURE_SYSTEM_INVALID",
  "IOS_CAPTURE_SYSTEM_FAILED",
  "IOS_CAPTURE_SYSTEM_CANCELED",
  "IOS_CAPTURE_SYSTEM_CLEANUP_FAILED",
  "IOS_CAPTURE_INVALID",
  "IOS_CAPTURE_BUSY",
  "IOS_CAPTURE_TARGET_DENIED",
  "IOS_CAPTURE_FAILED",
  "IOS_CAPTURE_CANCELLED",
  "IOS_CAPTURE_FRAME_INVALID",
  "IOS_CAPTURE_FRAME_TOO_LARGE",
  "IOS_PROCESS_UNSUPPORTED_HOST",
  "IOS_PROCESS_INVALID",
  "IOS_PROCESS_FAILED",
  "IOS_PROCESS_CANCELED",
  "IOS_PROCESS_TIMEOUT",
  "IOS_PROCESS_CLEANUP_FAILED",
  "IOS_TARGET_UNSUPPORTED_HOST",
  "IOS_TARGET_INVALID",
  "IOS_TARGET_CANCELED",
  "IOS_TARGET_COMMAND_FAILED",
  "IOS_TARGET_CLEANUP_FAILED",
  "IOS_XCTEST_UNSUPPORTED_HOST",
  "IOS_XCTEST_TOOLCHAIN_INVALID",
  "IOS_XCTEST_SOURCE_ESCAPE",
  "IOS_XCTEST_SOURCE_TOO_LARGE",
  "IOS_XCTEST_SOURCE_READ_FAILED",
  "IOS_XCTEST_BUILD_ESCAPE",
  "IOS_XCTEST_BUILD_INVALID",
  "IOS_XCTEST_BUILD_FAILED",
  "IOS_XCTEST_CANCELLED",
  "IOS_XCTEST_START_FAILED",
  "IOS_XCTEST_READY_INVALID",
  "IOS_XCTEST_HELPER_INVALID",
  "IOS_XCTEST_HELPER_BUILD_INVALID",
  "IOS_XCTEST_INPUT_INVALID",
  "IOS_XCTEST_INPUT_DENIED",
  "IOS_XCTEST_INPUT_CANCELLED",
  "IOS_XCTEST_INPUT_TIMEOUT",
  "IOS_XCTEST_INPUT_BUSY",
  "IOS_XCTEST_IPC_PATH_DENIED",
  "NATIVE_IOS_SELECTION_INVALID",
  "NATIVE_IOS_SELECTION_UNAVAILABLE",
  "NATIVE_IOS_SELECTION_AMBIGUOUS",
  "NATIVE_PREVIEW_UNAVAILABLE",
  "NATIVE_PREVIEW_BUSY",
  "NATIVE_PREVIEW_PREPARATION_REQUIRED",
]);
export type NativePreviewDiagnosticCode = z.infer<typeof NativePreviewDiagnosticCodeSchema>;
export const NativePreviewUpdateModeSchema = z.enum(["live", "bundled"]);
export type NativePreviewUpdateMode = z.infer<typeof NativePreviewUpdateModeSchema>;

export const NATIVE_BUILD_DIAGNOSTICS_MAX_BYTES = 32 * 1024;
/** Fixed compiler wording only; arbitrary build output is never a wire diagnostic. */
export const NativeBuildIssueMessageSchema = z.enum([
  "Cannot find a declaration in scope.",
  "Unresolved reference.",
  "Cannot convert a value to the expected type.",
  "A required argument is missing.",
  "An argument label does not match the declaration.",
  "Syntax error in source.",
  "This type has no matching member.",
  "An imported module could not be found.",
  "A required header file could not be found.",
  "The declaration is ambiguous.",
  "A declaration is duplicated.",
  "A type does not satisfy the required protocol.",
  "A value may be null here.",
  "A declaration or API is deprecated.",
  "The compiler reported an error.",
  "The compiler reported a warning.",
  "The compiler reported a note.",
  "Linking failed because a symbol could not be resolved.",
  "A required library or framework could not be found.",
  "Build configuration could not be resolved.",
]);
export const NativeBuildIssueSchema = z
  .object({
    severity: z.enum(["error", "warning", "note"]),
    message: NativeBuildIssueMessageSchema,
    location: z
      .object({
        path: z
          .string()
          .min(1)
          .max(512)
          .refine(
            (value) =>
              !value.includes("\\") &&
              Array.from(value).every(
                (character) => character.charCodeAt(0) >= 32 && character.charCodeAt(0) !== 127,
              ) &&
              !/^(?:\/|[A-Za-z]:)/u.test(value) &&
              value.split("/").every((part) => part !== "" && part !== "." && part !== ".."),
          ),
        line: z.number().int().positive().max(1_000_000).optional(),
        column: z.number().int().positive().max(1_000_000).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export const NativeBuildDiagnosticsSchema = z
  .object({
    stage: z.enum(["preparing", "compiling", "linking", "packaging"]),
    completedUnits: z.number().int().nonnegative().max(1_000_000),
    sequence: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    truncated: z.boolean(),
    issues: z.array(NativeBuildIssueSchema).max(64),
  })
  .strict()
  .refine(
    (value) =>
      new TextEncoder().encode(JSON.stringify(value)).byteLength <=
      NATIVE_BUILD_DIAGNOSTICS_MAX_BYTES,
  );
export type NativeBuildIssue = z.infer<typeof NativeBuildIssueSchema>;
export type NativeBuildDiagnostics = z.infer<typeof NativeBuildDiagnosticsSchema>;
export const NativeBuildStepSchema = z.enum([
  "prepare",
  "dependencies",
  "packager",
  "build",
  "boot",
  "install",
  "launch",
  "first-frame",
  "hot-reload",
  "hot-restart",
  "archive",
  "export",
  "download",
]);
export type NativeBuildStep = z.infer<typeof NativeBuildStepSchema>;
export const NativeBuildStepReasonSchema = z.enum([
  "not-required",
  "already-ready",
  "live-update",
  "bundled-mode",
  "unsupported",
  "preparation-required",
  "cancelled-before-start",
]);
export type NativeBuildStepReason = z.infer<typeof NativeBuildStepReasonSchema>;
const observationTime = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const NativeBuildTimelineAttemptSchema = z
  .object({
    id: z
      .string()
      .min(1)
      .max(160)
      .regex(/^[A-Za-z0-9_.:-]+$/u),
    targetId: targetId.optional(),
    revision: observationTime.optional(),
    startedAt: observationTime,
    finishedAt: observationTime.optional(),
    outcome: z.enum(["running", "succeeded", "failed", "cancelled"]),
    steps: z
      .array(
        z
          .object({
            sequence: observationTime,
            step: NativeBuildStepSchema,
            status: z.enum(["running", "succeeded", "failed", "skipped", "cancelled"]),
            observedAt: observationTime,
            startedAt: observationTime.optional(),
            finishedAt: observationTime.optional(),
            durationMs: observationTime.optional(),
            reason: NativeBuildStepReasonSchema.optional(),
          })
          .strict(),
      )
      .max(32),
  })
  .strict();
export const NativeBuildTimelineSchema = z
  .object({
    sequence: observationTime,
    truncated: z.boolean(),
    current: NativeBuildTimelineAttemptSchema.optional(),
    previous: NativeBuildTimelineAttemptSchema.optional(),
  })
  .strict()
  .refine((value) => new TextEncoder().encode(JSON.stringify(value)).byteLength <= 16 * 1024);
export type NativeBuildTimeline = z.infer<typeof NativeBuildTimelineSchema>;
export const NativeRuntimeConsoleCodeSchema = z.enum([
  "NATIVE_CONSOLE_UNAVAILABLE",
  "NATIVE_CONSOLE_SCOPE_LOST",
  "NATIVE_CONSOLE_LIMIT_REACHED",
  "NATIVE_CONSOLE_CLOSED",
]);
export type NativeRuntimeConsoleCode = z.infer<typeof NativeRuntimeConsoleCodeSchema>;
export const NativeRuntimeRecordCodeSchema = z.enum([
  "APP_LOG",
  "APP_WARNING",
  "APP_ERROR",
  "APP_TYPE_ERROR",
  "APP_REFERENCE_ERROR",
  "APP_RANGE_ERROR",
  "APP_ASSERTION_FAILED",
  "APP_UNHANDLED_EXCEPTION",
  "APP_NETWORK_FAILED",
  "APP_RENDER_FAILED",
]);
export const NativeRuntimeConsoleSchema = z
  .object({
    sequence: observationTime,
    state: z.enum(["starting", "streaming", "ended", "unavailable"]),
    code: NativeRuntimeConsoleCodeSchema.optional(),
    truncated: z.boolean(),
    suppressedCount: observationTime,
    records: z
      .array(
        z
          .object({
            sequence: observationTime,
            observedAt: observationTime,
            source: z.enum(["app-stdout", "app-stderr", "android-logcat", "flutter"]),
            level: z.enum(["debug", "info", "warning", "error"]),
            code: NativeRuntimeRecordCodeSchema,
            occurrences: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
            location: NativeBuildIssueSchema.shape.location,
          })
          .strict(),
      )
      .max(128),
  })
  .strict()
  .refine((value) => new TextEncoder().encode(JSON.stringify(value)).byteLength <= 32 * 1024);
export type NativeRuntimeConsole = z.infer<typeof NativeRuntimeConsoleSchema>;
export const NativePreviewStateSchema = z
  .object({
    projectId: boundedId,
    workspaceId,
    targetId: targetId.nullable(),
    revision: z.number().int().nonnegative(),
    phase: NativePreviewPhaseSchema,
    code: NativePreviewDiagnosticCodeSchema.optional(),
    idleDeadlineAt: z.number().int().nonnegative().optional(),
    idleStopped: z.boolean().optional(),
    buildDiagnostics: NativeBuildDiagnosticsSchema.optional(),
    runtimeConsole: NativeRuntimeConsoleSchema.optional(),
    buildTimeline: NativeBuildTimelineSchema.optional(),
  })
  .strict();
/** Text sizes, smallest to largest; each platform maps a step to its own value. */
export const NATIVE_SIMULATOR_TEXT_SIZES = 7;
export const NATIVE_SIMULATOR_PERMISSIONS = [
  "location",
  "camera",
  "microphone",
  "photos",
  "contacts",
  "calendar",
  "notifications",
] as const;
/** One setting a tester flips on a running device, as its Settings app would. */
export const NativeSimulatorSettingSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("appearance"), value: z.enum(["light", "dark"]) }).strict(),
  z
    .object({
      kind: z.literal("textSize"),
      value: z
        .number()
        .int()
        .min(0)
        .max(NATIVE_SIMULATOR_TEXT_SIZES - 1),
    })
    .strict(),
  /** iOS only. */
  z.object({ kind: z.literal("contrast"), value: z.boolean() }).strict(),
  /** Android only. */
  z.object({ kind: z.literal("airplane"), value: z.boolean() }).strict(),
  z
    .object({
      kind: z.literal("location"),
      value: z
        .object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) })
        .strict()
        .nullable(),
    })
    .strict(),
  /** A web page or a deep link into an app. */
  z
    .object({
      kind: z.literal("openUrl"),
      url: z.string().regex(/^[A-Za-z][A-Za-z0-9+.-]*:[^\s'"`$\\]{1,2000}$/u),
    })
    .strict(),
  z
    .object({
      kind: z.literal("permission"),
      app: z.string().regex(/^[A-Za-z0-9_][A-Za-z0-9._]{0,199}$/u),
      permission: z.enum(NATIVE_SIMULATOR_PERMISSIONS),
      grant: z.boolean(),
    })
    .strict(),
]);
export type NativeSimulatorSetting = z.infer<typeof NativeSimulatorSettingSchema>;
export const NativePreviewControlRequestSchema = z
  .object({
    type: z.literal("native.preview.control.request"),
    requestId: z.string().min(1).max(128),
    workspaceId,
    previewId: boundedId.max(64).optional(),
    includeBuildDiagnostics: z.boolean().optional(),
    includeRuntimeConsole: z.boolean().optional(),
    includeBuildTimeline: z.boolean().optional(),
    action: z.discriminatedUnion("kind", [
      z
        .object({
          kind: z.literal("inspect"),
          includeProjectSetup: z.boolean().optional(),
          includeWatchos: z.boolean().optional(),
          includeWearos: z.boolean().optional(),
          includeFlutter: z.boolean().optional(),
        })
        .strict(),
      z.object({ kind: z.literal("project-prepare"), platform }).strict(),
      z.object({ kind: z.literal("project-status") }).strict(),
      z.object({ kind: z.literal("project-cancel") }).strict(),
      z.object({ kind: z.literal("devices") }).strict(),
      z.object({ kind: z.literal("simulators") }).strict(),
      z
        .object({
          kind: z.literal("simulator-setting"),
          deviceId: boundedText,
          change: NativeSimulatorSettingSchema,
        })
        .strict(),
      z
        .object({
          kind: z.literal("simulator-power"),
          deviceId: boundedText,
          power: z.enum(["on", "off"]),
        })
        .strict(),
      z.object({ kind: z.literal("status") }).strict(),
      z.object({ kind: z.literal("stop") }).strict(),
      z.object({ kind: z.literal("close") }).strict(),
      z.object({ kind: z.literal("keep-running") }).strict(),
      z.object({ kind: z.literal("reload"), mode: z.enum(["hot-reload", "hot-restart"]) }).strict(),
      z.object({ kind: z.literal("setup-inspect") }).strict(),
      z.object({ kind: z.literal("setup-status") }).strict(),
      z
        .object({ kind: z.literal("setup-install"), acceptance: NativeToolAcceptanceSchema })
        .strict(),
      z.object({ kind: z.literal("setup-cancel") }).strict(),
      z
        .object({
          kind: z.literal("start"),
          targetId,
          includeWatchos: z.boolean().optional(),
          includeWearos: z.boolean().optional(),
          includeFlutter: z.boolean().optional(),
          variant: variant.optional(),
          scheme: boundedText.optional(),
          simulatorId: boundedId.optional(),
          updateMode: NativePreviewUpdateModeSchema.optional(),
        })
        .strict(),
    ]),
  })
  .strict();
export const NativeSimulatorSchema = z
  .object({
    id: boundedText,
    platform,
    name: boundedText,
    detail: boundedText,
    state: z.enum(["on", "starting", "off"]),
    /** A disposable copy a preview made for itself. */
    preview: z.boolean(),
  })
  .strict();
export type NativeSimulator = z.infer<typeof NativeSimulatorSchema>;
const errorResult = z
  .object({
    ok: z.literal(false),
    code: z.enum([
      "NATIVE_TARGET_DENIED",
      "NATIVE_PREVIEW_FAILED",
      "NATIVE_PREVIEW_BUSY",
      "NATIVE_PREVIEW_UNAVAILABLE",
    ]),
  })
  .strict();
const successResult = z
  .object({
    ok: z.literal(true),
    state: NativePreviewStateSchema.optional(),
    setup: NativeToolSetupSchema.optional(),
    projectPreparation: NativeProjectPreparationSchema.optional(),
    inventory: z
      .object({
        targets: z.array(NativePreviewTargetSchema).max(32),
        requirements: z.array(NativePreviewRequirementSchema).max(32),
        setupRequired: z.boolean(),
        projectSetup: NativeProjectSetupSchema.optional(),
      })
      .strict()
      .optional(),
    devices: z.array(NativePreviewDeviceSchema).max(32).optional(),
    simulators: z.array(NativeSimulatorSchema).max(128).optional(),
    /** What a simulator-setting change did, in a few words. */
    applied: z.string().max(200).optional(),
  })
  .strict();
export const NativePreviewControlResponseSchema = z
  .object({
    type: z.literal("native.preview.control.response"),
    payload: z
      .object({
        requestId: z.string().min(1).max(128),
        workspaceId,
        previewId: boundedId.max(64).optional(),
        result: z.union([errorResult, successResult]),
      })
      .strict(),
  })
  .strict();
export type NativePreviewControlRequest = z.infer<typeof NativePreviewControlRequestSchema>;
export type NativePreviewControlResponse = z.infer<typeof NativePreviewControlResponseSchema>;
export type NativePreviewTarget = z.infer<typeof NativePreviewTargetSchema>;
export type NativePreviewRequirement = z.infer<typeof NativePreviewRequirementSchema>;
export type NativePreviewState = z.infer<typeof NativePreviewStateSchema>;
