import { z } from "zod";

/** Store upload target for a user project's release. */
export const StorePlatformSchema = z.enum(["ios", "android"]);

/** Google Play release destination selected by the Publish wizard. */
export const AndroidReleaseSchema = z.object({
  track: z.enum(["internal", "alpha", "beta", "production"]),
  releaseStatus: z.enum(["draft", "completed"]),
});

/** Static Android release metadata known from the project's app.json, when present. */
export const AndroidReleaseInfoSchema = z.object({
  track: AndroidReleaseSchema.shape.track,
  releaseStatus: AndroidReleaseSchema.shape.releaseStatus,
  appIdentifier: z.string().max(200).nullable(),
  versionName: z.string().max(200).nullable(),
  versionCode: z.number().int().min(0).nullable(),
  versionCodeWillIncrement: z.boolean(),
});

/**
 * What tree a release is built from. `branch` releases the committed state of a chosen
 * branch (the host checks it out first); `current-tree` releases exactly what is checked
 * out. `push-uncommitted` is legacy and no longer offered by the client.
 */
export const ReleaseSourceChoiceSchema = z.enum(["push-uncommitted", "current-tree", "branch"]);

export const ReleaseStepIdSchema = z.enum(["push", "checkout", "build", "submit"]);

export const ReleaseStepSchema = z.object({
  id: ReleaseStepIdSchema,
  title: z.string().max(200),
  detail: z.string().max(2000),
});

export const ReleaseSourceStateSchema = z.object({
  branch: z.string().nullable(),
  dirty: z.boolean(),
  unpushed: z.number().int().min(0),
  // COMPAT(releaseBranchSource): added in Amble v0.1.x staging; absent on older hosts.
  githubConnected: z.boolean().optional(),
  branches: z.array(z.string().max(200)).max(500).optional(),
});

/** One requirement the wizard shows on its checklist. */
export const ReleasePrerequisiteIdSchema = z.enum([
  "app-identity",
  "git-source",
  "fastlane",
  "credentials",
  "android-project",
  "android-toolchain",
  "android-signing",
  "ios-host",
  "ios-artifact",
]);

/**
 * `satisfied` is done, `missing` is fixable and shown with its fix, `manual` is a
 * step Amble does not perform (it needs the owner or another machine).
 */
export const ReleasePrerequisiteStatusSchema = z.enum(["satisfied", "missing", "manual"]);

/** A one-tap install the host will run, limited to its fixed recipe list. */
export const ReleaseInstallRecipeSchema = z.object({
  recipeId: z.enum(["fastlane-gem", "fastlane-brew"]),
  label: z.string().max(200),
  command: z.string().max(2000),
});

export const ReleasePrerequisiteSchema = z.object({
  id: ReleasePrerequisiteIdSchema,
  label: z.string().max(200),
  status: ReleasePrerequisiteStatusSchema,
  detail: z.string().max(2000),
  fix: z.string().max(2000).nullable(),
  docUrl: z.string().max(2000).nullable(),
  install: ReleaseInstallRecipeSchema.nullable(),
});

/**
 * Owner consent to evaluate executable Expo configuration (app.config.js or app.config.ts).
 * The host keys it to the project and the content hash it was shown, so a changed file asks again.
 */
export const StoreProjectCodeConsentSchema = z.object({
  status: z.enum(["not-required", "required", "stale", "granted"]),
  /** SHA-256 of the executable config files, or null when the project has none. */
  configHash: z.string().max(128).nullable(),
});
export type StoreProjectCodeConsent = z.infer<typeof StoreProjectCodeConsentSchema>;

/** Record the Owner's consent for the exact executable configuration they were shown. */
export const StoreProjectCodeConsentGrantRequestSchema = z.object({
  type: z.literal("publish.store.project_code.consent.request"),
  cwd: z.string(),
  configHash: z.string().min(1).max(128),
  confirm: z.literal(true),
  requestId: z.string(),
});

export const StoreProjectCodeConsentGrantResponseSchema = z.object({
  type: z.literal("publish.store.project_code.consent.response"),
  payload: z.object({
    status: z.enum(["saved", "stale", "failed"]),
    /** The hash now current on disk; differs from the request when `stale`. */
    configHash: z.string().max(128).nullable(),
    message: z.string().max(2000),
    requestId: z.string(),
  }),
});

/** Ask the host what a release would do before anything runs. */
export const StoreReleaseInspectRequestSchema = z
  .object({
    type: z.literal("publish.store.inspect.request"),
    /** One-shot explicit consent to execute the project's Expo configuration. */
    allowProjectCode: z.literal(true).optional(),
    cwd: z.string().optional(),
    platform: StorePlatformSchema,
    sourceChoice: ReleaseSourceChoiceSchema,
    /** Required when `sourceChoice` is `branch`. */
    branch: z.string().max(200).optional(),
    androidRelease: AndroidReleaseSchema.optional(),
    requestId: z.string(),
  })
  .superRefine((value, ctx) => {
    if (value.platform === "ios" && value.androidRelease) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["androidRelease"],
        message: "androidRelease is only valid for Android",
      });
    }
  });

export const StoreReleaseInspectResponseSchema = z.object({
  type: z.literal("publish.store.inspect.response"),
  payload: z.object({
    platform: StorePlatformSchema,
    status: z.enum(["ready", "manual"]),
    /** Static inspection found executable config; the user may explicitly read it. */
    configurationExecutionRequired: z.boolean().optional(),
    // COMPAT(storePublishConfigConsent): added 2026-11-25; absent hosts have no
    // Owner consent gate. Clients must not auto-read project config without it.
    projectCodeConsent: StoreProjectCodeConsentSchema.optional(),
    reason: z.string().nullable(),
    nextStep: z.string().nullable(),
    confirmLabel: z.string().nullable(),
    steps: z.array(ReleaseStepSchema),
    source: ReleaseSourceStateSchema,
    // COMPAT(storePublishChecklist): added in Amble v0.1.x staging; absent on older
    // hosts that only return the single-blocker plan. Remove after 2027-09-17.
    prerequisites: z.array(ReleasePrerequisiteSchema).optional(),
    // COMPAT(androidRelease): absent on older hosts; clients must fall back to legacy
    // internal/draft presentation and reject other requested destinations.
    release: AndroidReleaseInfoSchema.optional(),
    requestId: z.string(),
  }),
});

/** Run the checked plan. `confirm` must be literally true: no implicit release. */
export const StoreReleaseRunRequestSchema = z
  .object({
    type: z.literal("publish.store.release.request"),
    cwd: z.string().optional(),
    platform: StorePlatformSchema,
    sourceChoice: ReleaseSourceChoiceSchema,
    /** Required when `sourceChoice` is `branch`. */
    branch: z.string().max(200).optional(),
    androidRelease: AndroidReleaseSchema.optional(),
    confirm: z.literal(true),
    requestId: z.string(),
  })
  .superRefine((value, ctx) => {
    if (value.platform === "ios" && value.androidRelease) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["androidRelease"],
        message: "androidRelease is only valid for Android",
      });
    }
  });

export const StoreReleaseRunResponseSchema = z.object({
  type: z.literal("publish.store.release.response"),
  payload: z.object({
    platform: StorePlatformSchema,
    status: z.enum(["completed", "failed"]),
    message: z.string(),
    // COMPAT(androidRelease): older hosts omit this echo; clients must accept legacy
    // internal/draft completions and require it for non-default destinations.
    androidRelease: AndroidReleaseSchema.optional(),
    requestId: z.string(),
  }),
});

/**
 * Install one host tool the release needs, chosen from the host's fixed recipe list.
 * `confirm` must be literally true: the host never installs implicitly.
 */
export const StoreInstallRequestSchema = z.object({
  type: z.literal("publish.store.install.request"),
  cwd: z.string().optional(),
  recipeId: ReleaseInstallRecipeSchema.shape.recipeId,
  confirm: z.literal(true),
  requestId: z.string(),
});

export const StoreInstallResponseSchema = z.object({
  type: z.literal("publish.store.install.response"),
  payload: z.object({
    recipeId: ReleaseInstallRecipeSchema.shape.recipeId,
    status: z.enum(["completed", "failed"]),
    message: z.string(),
    requestId: z.string(),
  }),
});

/**
 * Save a store credential file on the host. The content is written to the project's
 * `.amble/store/` folder on the user's machine and is never stored by Amble.
 */
export const StoreCredentialRequestSchema = z.object({
  type: z.literal("publish.store.credential.request"),
  cwd: z.string(),
  platform: StorePlatformSchema,
  credential: z.string().max(20000),
  requestId: z.string(),
});

export const StoreCredentialResponseSchema = z.object({
  type: z.literal("publish.store.credential.response"),
  payload: z.object({
    platform: StorePlatformSchema,
    status: z.enum(["saved", "invalid", "failed"]),
    message: z.string().max(2000),
    requestId: z.string(),
  }),
});

/**
 * Write the project's own store identity (`expo.android.package` or
 * `expo.ios.bundleIdentifier`) into app.json on the host.
 */
export const StoreIdentityRequestSchema = z.object({
  type: z.literal("publish.store.identity.request"),
  cwd: z.string(),
  platform: StorePlatformSchema,
  identifier: z.string().max(200),
  requestId: z.string(),
});

export const StoreIdentityResponseSchema = z.object({
  type: z.literal("publish.store.identity.response"),
  payload: z.object({
    platform: StorePlatformSchema,
    status: z.enum(["saved", "invalid", "failed"]),
    message: z.string().max(2000),
    requestId: z.string(),
  }),
});

/** Release target the Publish wizard starts from. Closed enum, never a command. */
export const StoreTargetSchema = z.enum(["mobile", "desktop", "custom"]);

/**
 * The curated fastlane actions the host will run. The client sends this id, never an
 * action name, lane or command (ADR-0021).
 */
export const FastlaneActionIdSchema = z.enum([
  "android.supply",
  "ios.deliver",
  "ios.pilot",
  "ios.precheck",
  "ios.snapshot",
  "android.screengrab",
  "screenshots.frame",
  "ios.match",
  "ios.sigh",
  "ios.cert",
  "ios.pem",
  "android.validate_credentials",
  "ios.latest_testflight_build_number",
  "android.track_version_codes",
]);

/**
 * The closed parameter set a registry action may receive. An action declares which of
 * these it reads; a value for an undeclared parameter is refused by the host.
 */
export const FastlaneActionParametersSchema = z.object({
  track: z.enum(["internal", "alpha", "beta", "production"]).optional(),
  releaseStatus: z.enum(["draft", "completed", "halted", "inProgress"]).optional(),
  submitForReview: z.boolean().optional(),
  automaticRelease: z.boolean().optional(),
  phasedRelease: z.boolean().optional(),
  uploadMetadata: z.boolean().optional(),
  uploadScreenshots: z.boolean().optional(),
  changelog: z.string().max(4000).optional(),
  locales: z.array(z.string().max(20)).max(50).optional(),
  devices: z.array(z.string().max(60)).max(20).optional(),
  testers: z.array(z.string().max(200)).max(200).optional(),
  groups: z.array(z.string().max(200)).max(50).optional(),
  // COMPAT(screenshotPlatform): added in v0.1.5 (2026-09-30); retain through 2026-12-31. Omitted by old peers; defaults to iOS.
  screenshotPlatform: StorePlatformSchema.optional(),
});

/** Run one curated fastlane action. `confirm` must be literally true. */
export const StoreActionRequestSchema = z.object({
  type: z.literal("publish.store.action.request"),
  cwd: z.string(),
  target: StoreTargetSchema,
  actionId: FastlaneActionIdSchema,
  parameters: FastlaneActionParametersSchema.optional(),
  confirm: z.literal(true),
  requestId: z.string(),
});

export const StoreActionResponseSchema = z.object({
  type: z.literal("publish.store.action.response"),
  payload: z.object({
    target: StoreTargetSchema,
    actionId: FastlaneActionIdSchema,
    /** Registry version the host executed, so the client can detect drift. */
    registryVersion: z.number().int(),
    status: z.enum(["completed", "failed"]),
    message: z.string(),
    // COMPAT(storeActionValue): added in 0.9.7; optional so an older client keeps parsing.
    // Only an action the registry marks as reporting a value sends one, and the host
    // sanitizes it to a single short line. A host that predates this field omits it.
    value: z.string().max(400).optional(),
    // COMPAT(storeActionDiagnostics): added in v0.1.5 (2026-09-30); retain through 2026-12-31. Fixed diagnostics, absent on older hosts.
    code: z.string().max(100).optional(),
    nextStep: z.string().max(2000).optional(),
    requestId: z.string(),
  }),
});

/** Declared parameter names a registry action may read. Mirrors the parameters object. */
export const FastlaneParameterNameSchema = z.enum([
  "track",
  "releaseStatus",
  "submitForReview",
  "automaticRelease",
  "phasedRelease",
  "uploadMetadata",
  "uploadScreenshots",
  "changelog",
  "locales",
  "devices",
  "testers",
  "groups",
  "screenshotPlatform",
]);

/** UI grouping for the curated action catalog. `group` is stable wire data. */
export const StoreActionGroupSchema = z.enum([
  "Upload",
  "TestFlight",
  "Quality checks",
  "Code signing",
  "Screenshots",
  "Versioning",
]);

export const StoreActionRiskSchema = z.enum(["read-only", "reversible", "irreversible"]);

/**
 * Store the action applies to, for filtering the catalog. `any` is an action whose
 * command does not depend on the store (for example `frameit`).
 */
export const StoreActionPlatformSchema = z.enum(["ios", "android", "any"]);

/** One curated action as the host advertises it. Describes, never executes. */
export const StoreActionCatalogEntrySchema = z.object({
  id: FastlaneActionIdSchema,
  targets: z.array(StoreTargetSchema).min(1),
  platform: StoreActionPlatformSchema.optional(),
  group: StoreActionGroupSchema,
  label: z.string().max(200),
  summary: z.string().max(2000),
  parameters: z.array(FastlaneParameterNameSchema),
  requiredParameters: z.array(FastlaneParameterNameSchema),
  risk: StoreActionRiskSchema,
  // COMPAT(storeActionUnmet): added in 0.9.7; optional so an older client keeps parsing.
  // One plain-language line naming what this project still needs before the action can
  // run. Absent means the host reported no readiness for this project, not that the
  // action is ready; a client with no readiness support must not read it as ready.
  unmet: z.string().max(500).optional(),
});

/** List the curated action catalog so a client can render forms from the registry. */
export const StoreActionsListRequestSchema = z.object({
  type: z.literal("publish.store.actions.list.request"),
  /** One-shot explicit consent to execute the project's Expo configuration. */
  allowProjectCode: z.literal(true).optional(),
  cwd: z.string().optional(),
  // COMPAT(storeCatalogVersion): added in v0.1.5 (2026-09-30); retain through 2026-12-31. v1 peers cannot parse new parameter enum values.
  // A missing version asks the host for the original parameter vocabulary.
  catalogVersion: z.number().int().min(1).optional(),
  requestId: z.string(),
});

export const StoreActionsListResponseSchema = z.object({
  type: z.literal("publish.store.actions.list.response"),
  payload: z.object({
    registryVersion: z.number().int(),
    configurationExecutionRequired: z.boolean().optional(),
    // COMPAT(storePublishConfigConsent): added 2026-11-25; absent hosts have no
    // Owner consent gate. Clients must not auto-read project config without it.
    projectCodeConsent: StoreProjectCodeConsentSchema.optional(),
    actions: z.array(StoreActionCatalogEntrySchema),
    requestId: z.string(),
  }),
});

/** Save a code-signing credential: the signing repository config or the match password. */
export const StoreSigningCredentialRequestSchema = z.object({
  type: z.literal("publish.store.signing_credential.request"),
  cwd: z.string(),
  kind: z.enum(["signing-repo", "match-password"]),
  credential: z.string().max(20000),
  requestId: z.string(),
});

export const StoreSigningCredentialResponseSchema = z.object({
  type: z.literal("publish.store.signing_credential.response"),
  payload: z.object({
    kind: z.enum(["signing-repo", "match-password"]),
    status: z.enum(["saved", "invalid", "failed"]),
    message: z.string().max(2000),
    requestId: z.string(),
  }),
});

/**
 * A publish script the host will run by id. With `server_info.features.storePublishOwnerScripts`
 * these are the scripts an Owner saved (ADR-0324); older hosts list project declarations.
 */
export const PublishScriptSchema = z.object({
  id: z.string().min(1).max(120),
  label: z.string().max(200),
  command: z.string().max(2000),
  // COMPAT(storePublishOwnerScripts): added 2026-11-25, remove the optionality after
  // 2027-05-25. Absent on older hosts.
  program: z.string().max(500).optional(),
  args: z.array(z.string().max(2000)).max(100).optional(),
  desktop: z.boolean().optional(),
  /** What this command runs changed since it was saved; it will not run until saved again. */
  needsReview: z.boolean().optional(),
});

/** A command a project file proposes. It cannot run until an Owner saves it. */
export const PublishScriptSuggestionSchema = z.object({
  id: z.string().min(1).max(120),
  label: z.string().max(200),
  program: z.string().max(500),
  args: z.array(z.string().max(2000)).max(100),
  command: z.string().max(2000),
  desktop: z.boolean(),
  status: z.enum(["new", "added", "changed"]),
});

export const PublishVersionCommandSchema = z.object({
  program: z.string().max(500),
  args: z.array(z.string().max(2000)).max(100),
  command: z.string().max(2000),
  credentials: z.boolean(),
});

export const PublishOwnerScriptsSchema = z.object({
  /** True only for an Owner connection; the host checks again on every change. */
  canEdit: z.boolean(),
  suggestions: z.array(PublishScriptSuggestionSchema).max(50),
  /** The saved Android version step; null until an Owner decides. */
  versionStep: z
    .object({
      mode: z.enum(["command", "default"]),
      command: PublishVersionCommandSchema.optional(),
      needsReview: z.boolean().optional(),
    })
    .nullable(),
  versionStepSuggestion: PublishVersionCommandSchema.nullable(),
});

export const StoreScriptListRequestSchema = z.object({
  type: z.literal("publish.script.list.request"),
  cwd: z.string(),
  /** Ask for suggestions and the version step. Clients that omit it get an update notice. */
  includeOwnerScripts: z.literal(true).optional(),
  requestId: z.string(),
});

export const StoreScriptListResponseSchema = z.object({
  type: z.literal("publish.script.list.response"),
  payload: z.object({
    scripts: z.array(PublishScriptSchema),
    owner: PublishOwnerScriptsSchema.optional(),
    requestId: z.string(),
  }),
});

/** Owner only: create a saved script, or replace the one with `scriptId`. */
export const StoreScriptSaveRequestSchema = z.object({
  type: z.literal("publish.script.save.request"),
  cwd: z.string().max(4000),
  scriptId: z.string().min(1).max(120).optional(),
  label: z.string().max(200),
  program: z.string().max(500),
  args: z.array(z.string().max(2000)).max(100),
  desktop: z.boolean(),
  confirm: z.literal(true),
  requestId: z.string(),
});

const PublishScriptChangeResultSchema = z.object({
  status: z.enum(["saved", "failed"]),
  message: z.string().max(2000),
  scriptId: z.string().max(120).optional(),
  diagnosticCode: z.string().max(100).optional(),
  requestId: z.string(),
});

export const StoreScriptSaveResponseSchema = z.object({
  type: z.literal("publish.script.save.response"),
  payload: PublishScriptChangeResultSchema,
});

/** Owner only. */
export const StoreScriptDeleteRequestSchema = z.object({
  type: z.literal("publish.script.delete.request"),
  cwd: z.string().max(4000),
  scriptId: z.string().min(1).max(120),
  confirm: z.literal(true),
  requestId: z.string(),
});

export const StoreScriptDeleteResponseSchema = z.object({
  type: z.literal("publish.script.delete.response"),
  payload: PublishScriptChangeResultSchema,
});

/** Owner only: the Android version step Publish runs before building. */
export const StoreVersionStepSaveRequestSchema = z.object({
  type: z.literal("publish.script.version_step.request"),
  cwd: z.string().max(4000),
  mode: z.enum(["command", "default", "unset"]),
  program: z.string().max(500).optional(),
  args: z.array(z.string().max(2000)).max(100).optional(),
  credentials: z.boolean().optional(),
  confirm: z.literal(true),
  requestId: z.string(),
});

export const StoreVersionStepSaveResponseSchema = z.object({
  type: z.literal("publish.script.version_step.response"),
  payload: PublishScriptChangeResultSchema,
});

/** Run one declared publish script by id. `confirm` must be literally true. */
export const StoreScriptRunRequestSchema = z.object({
  type: z.literal("publish.script.run.request"),
  cwd: z.string(),
  scriptId: z.string().max(120),
  confirm: z.literal(true),
  requestId: z.string(),
});

export const StoreScriptRunResponseSchema = z.object({
  type: z.literal("publish.script.run.response"),
  payload: z.object({
    scriptId: z.string(),
    status: z.enum(["completed", "failed"]),
    message: z.string(),
    diagnosticCode: z.string().max(100).optional(),
    requestId: z.string(),
  }),
});

/** Desktop release target: inspect the project's packaging config, then run it. */
export const DesktopReleaseInspectRequestSchema = z.object({
  type: z.literal("publish.desktop.inspect.request"),
  cwd: z.string(),
  requestId: z.string(),
});

/** Platform a desktop build may target. Closed enum, never a command. */
export const DesktopBuildTargetSchema = z.enum(["mac", "win", "linux"]);

/** Signed production build, or an unsigned build for testing. */
export const DesktopSigningModeSchema = z.enum(["sign", "skip"]);

/** Upload to the project's configured publish destination, or keep installers local. */
export const DesktopReleaseDestinationSchema = z.enum(["upload", "local"]);

export const DesktopBuildTargetStatusSchema = z.object({
  id: DesktopBuildTargetSchema,
  supported: z.boolean(),
  detail: z.string().nullable(),
});

export const DesktopSigningStatusSchema = z.object({
  /** null when the host cannot tell without running a build. */
  configured: z.boolean().nullable(),
  detail: z.string(),
});

/**
 * The project's own electron-builder publish destination, as read by the host. `provider: null`
 * with `opaque: false` means the configuration was read and declares no destination. `opaque`
 * means the host could not read the configuration as text, so absence cannot be proven and the
 * upload is not refused on a missing provider.
 */
export const DesktopReleasePublishSchema = z.object({
  provider: z.string().min(1).max(60).nullable(),
  opaque: z.boolean(),
});

export const DesktopReleaseInspectResponseSchema = z.object({
  type: z.literal("publish.desktop.inspect.response"),
  payload: z.object({
    status: z.enum(["ready", "manual"]),
    reason: z.string().nullable(),
    nextStep: z.string().nullable(),
    configPath: z.string().nullable(),
    // COMPAT(desktopBuildOptions): added in Amble staging; optional so older clients keep
    // parsing. Gate the option UI on `server_info.features.storePublishDesktopOptions`.
    hostPlatform: z.enum(["darwin", "win32", "linux"]).optional(),
    targets: z.array(DesktopBuildTargetStatusSchema).optional(),
    signing: DesktopSigningStatusSchema.optional(),
    outputDir: z.string().optional(),
    // COMPAT(desktopPublishProvider): added in Amble staging; optional so older clients keep
    // parsing. Names the project's publish destination so the review can disable upload and
    // refuse it when the project declares none.
    publish: DesktopReleasePublishSchema.optional(),
    // COMPAT(desktopScripts): added 2026-10-02; retain through 2027-01-02. Existing
    // script RPCs execute these IDs; old clients still find them under Custom.
    scripts: z.array(PublishScriptSchema).max(20).optional(),
    requestId: z.string(),
  }),
});

export const DesktopReleaseRunRequestSchema = z.object({
  type: z.literal("publish.desktop.run.request"),
  cwd: z.string(),
  // COMPAT(desktopBuildOptions): optional; an older host strips these and builds with
  // its own config. New clients gate the selection UI on the feature flag.
  targets: z.array(DesktopBuildTargetSchema).min(1).max(3).optional(),
  signing: DesktopSigningModeSchema.optional(),
  destination: DesktopReleaseDestinationSchema.optional(),
  confirm: z.literal(true),
  requestId: z.string(),
});

export const DesktopReleaseRunResponseSchema = z.object({
  type: z.literal("publish.desktop.run.response"),
  payload: z.object({
    status: z.enum(["completed", "failed"]),
    message: z.string(),
    artifacts: z
      .array(
        z.object({
          path: z.string().max(2000),
          bytes: z.number().int().nonnegative(),
        }),
      )
      .max(20)
      .optional(),
    outputDir: z.string().max(500).optional(),
    requestId: z.string(),
  }),
});

/**
 * Web hosting targets. The client sends the provider id and a declared action; the
 * host runs the provider's own CLI. Replit has no deploy CLI, so it is guided only.
 */
export const WebProviderSchema = z.enum([
  "vercel",
  "netlify",
  "railway",
  "replit",
  // COMPAT(storePublishWebExtraProviders): added 2026-11-25. Older clients cannot parse these,
  // so the host lists them only for an inspect request carrying `providerCatalog` 2 or later.
  "cloudflare",
  "fly",
  "surge",
]);

export const WebProviderStatusSchema = z.object({
  id: WebProviderSchema,
  label: z.string().max(100),
  configured: z.boolean(),
  configPaths: z.array(z.string().max(500)).max(10),
  cliInstalled: z.boolean(),
  cliCommand: z.string().max(100),
  linked: z.boolean(),
  tokenSaved: z.boolean(),
  installRecipeId: z.string().max(100).nullable(),
  canDeploy: z.boolean(),
  nextStep: z.string().max(2000).nullable(),
  detail: z.string().max(2000),
  cliAuth: z.enum(["authenticated", "required", "unknown"]).optional(),
  connectionSupported: z.boolean().optional(),
  destination: z.string().max(150).optional(),
  // COMPAT(storePublishWebExtraProviders): false when the destination comes from a project
  // file, so there is no link step. Absent means the link step applies.
  linkSupported: z.boolean().optional(),
  setup: z
    .object({
      action: z.enum(["login", "link"]),
      status: z.enum(["running", "completed", "failed"]),
      terminalId: z.string().max(200).nullable(),
      diagnosticCode: z.string().max(100).optional(),
    })
    .optional(),
});

export const WebReleaseInspectRequestSchema = z.object({
  type: z.literal("publish.web.inspect.request"),
  cwd: z.string(),
  includeCliConnection: z.literal(true).optional(),
  // COMPAT(storePublishWebExtraProviders): added 2026-11-25, make unconditional after
  // 2027-05-25. A missing value gets only the four original providers.
  providerCatalog: z.number().int().min(1).optional(),
  requestId: z.string(),
});

export const WebReleaseInspectResponseSchema = z.object({
  type: z.literal("publish.web.inspect.response"),
  payload: z.object({
    providers: z.array(WebProviderStatusSchema),
    requestId: z.string(),
  }),
});

/** Save a provider API token under the project's `.amble/store/`. */
export const WebTokenRequestSchema = z.object({
  type: z.literal("publish.web.token.request"),
  cwd: z.string(),
  provider: WebProviderSchema,
  token: z.string().max(20000),
  requestId: z.string(),
});

export const WebTokenResponseSchema = z.object({
  type: z.literal("publish.web.token.response"),
  payload: z.object({
    provider: WebProviderSchema,
    status: z.enum(["saved", "invalid", "failed"]),
    message: z.string().max(2000),
    requestId: z.string(),
  }),
});

/** Install one host-advertised CLI recipe. `confirm` must be literally true. */
export const WebInstallRequestSchema = z.object({
  type: z.literal("publish.web.install.request"),
  cwd: z.string(),
  provider: WebProviderSchema,
  recipeId: z.string().max(100),
  confirm: z.literal(true),
  requestId: z.string(),
});

export const WebInstallResponseSchema = z.object({
  type: z.literal("publish.web.install.response"),
  payload: z.object({
    provider: WebProviderSchema,
    recipeId: z.string().max(100),
    status: z.enum(["completed", "failed"]),
    message: z.string().max(2000),
    requestId: z.string(),
  }),
});

/** Deploy the current project with the provider's CLI. `confirm` must be literally true. */
export const WebRunRequestSchema = z.object({
  type: z.literal("publish.web.run.request"),
  cwd: z.string(),
  provider: WebProviderSchema,
  useCliConnection: z.literal(true).optional(),
  confirm: z.literal(true),
  requestId: z.string(),
});

/** Fixed provider login/link in a host-owned terminal; never arbitrary commands. */
export const WebSetupRequestSchema = z.object({
  type: z.literal("publish.web.setup.request"),
  cwd: z.string().max(4000),
  provider: WebProviderSchema,
  action: z.enum(["login", "link", "cancel"]),
  confirm: z.literal(true),
  requestId: z.string(),
});

export const WebSetupResponseSchema = z.object({
  type: z.literal("publish.web.setup.response"),
  payload: z.object({
    provider: WebProviderSchema,
    status: z.enum(["running", "completed", "failed", "cancelled"]),
    terminalId: z.string().max(200).nullable(),
    message: z.string().max(2000),
    diagnosticCode: z.string().max(100).optional(),
    requestId: z.string(),
  }),
});

export const WebRunResponseSchema = z.object({
  type: z.literal("publish.web.run.response"),
  payload: z.object({
    provider: WebProviderSchema,
    status: z.enum(["completed", "failed"]),
    message: z.string().max(4000),
    url: z.string().max(2000).nullable(),
    diagnosticCode: z.string().max(100).optional(),
    requestId: z.string(),
  }),
});

/** Guided screenshot setup: inspect which scaffolding is missing, then write one piece. */
export const ScreenshotScaffoldIdSchema = z.enum([
  "ios-snapfile",
  "ios-ui-test",
  "android-screengrabfile",
  "android-instrumentation-test",
]);

export const StoreScaffoldInspectRequestSchema = z.object({
  type: z.literal("publish.scaffold.inspect.request"),
  cwd: z.string(),
  requestId: z.string(),
});

export const StoreScaffoldItemSchema = z.object({
  id: ScreenshotScaffoldIdSchema,
  label: z.string().max(200),
  path: z.string().max(2000),
  exists: z.boolean(),
  // COMPAT(screenshotPreview): added in v0.1.5 (2026-09-30); retain through 2026-12-31. Optional for pre-0.9.7-beta.65 peers. Generated
  // starter content only; never the contents of an existing project file.
  content: z.string().max(20000).optional(),
  unmet: z.string().max(500).optional(),
});

export const StoreScaffoldInspectResponseSchema = z.object({
  type: z.literal("publish.scaffold.inspect.response"),
  payload: z.object({
    items: z.array(StoreScaffoldItemSchema),
    requestId: z.string(),
  }),
});

export const StoreScaffoldWriteRequestSchema = z.object({
  type: z.literal("publish.scaffold.write.request"),
  cwd: z.string(),
  scaffoldId: ScreenshotScaffoldIdSchema,
  confirm: z.literal(true),
  requestId: z.string(),
});

export const StoreScaffoldWriteResponseSchema = z.object({
  type: z.literal("publish.scaffold.write.response"),
  payload: z.object({
    scaffoldId: ScreenshotScaffoldIdSchema,
    status: z.enum(["written", "refused", "failed"]),
    message: z.string(),
    requestId: z.string(),
  }),
});

export type StoreInstallRequest = z.infer<typeof StoreInstallRequestSchema>;
export type StoreInstallResponse = z.infer<typeof StoreInstallResponseSchema>;
export type StoreCredentialRequest = z.infer<typeof StoreCredentialRequestSchema>;
export type StoreCredentialResponse = z.infer<typeof StoreCredentialResponseSchema>;
export type StoreIdentityRequest = z.infer<typeof StoreIdentityRequestSchema>;
export type StoreIdentityResponse = z.infer<typeof StoreIdentityResponseSchema>;
export type StoreActionRequest = z.infer<typeof StoreActionRequestSchema>;
export type StoreActionResponse = z.infer<typeof StoreActionResponseSchema>;
export type StoreTarget = z.infer<typeof StoreTargetSchema>;
export type FastlaneActionId = z.infer<typeof FastlaneActionIdSchema>;
export type FastlaneActionParameters = z.infer<typeof FastlaneActionParametersSchema>;
export type FastlaneParameterName = z.infer<typeof FastlaneParameterNameSchema>;
export type StoreActionGroup = z.infer<typeof StoreActionGroupSchema>;
export type StoreActionRisk = z.infer<typeof StoreActionRiskSchema>;
export type StoreActionPlatform = z.infer<typeof StoreActionPlatformSchema>;
export type StoreActionCatalogEntry = z.infer<typeof StoreActionCatalogEntrySchema>;
export type StoreActionsListRequest = z.infer<typeof StoreActionsListRequestSchema>;
export type StoreActionsListResponse = z.infer<typeof StoreActionsListResponseSchema>;
export type StoreSigningCredentialRequest = z.infer<typeof StoreSigningCredentialRequestSchema>;
export type StoreSigningCredentialResponse = z.infer<typeof StoreSigningCredentialResponseSchema>;
export type PublishScript = z.infer<typeof PublishScriptSchema>;
export type StoreScriptListRequest = z.infer<typeof StoreScriptListRequestSchema>;
export type StoreScriptListResponse = z.infer<typeof StoreScriptListResponseSchema>;
export type StoreScriptRunRequest = z.infer<typeof StoreScriptRunRequestSchema>;
export type StoreScriptRunResponse = z.infer<typeof StoreScriptRunResponseSchema>;
export type PublishScriptSuggestion = z.infer<typeof PublishScriptSuggestionSchema>;
export type PublishVersionCommand = z.infer<typeof PublishVersionCommandSchema>;
export type PublishOwnerScripts = z.infer<typeof PublishOwnerScriptsSchema>;
export type StoreScriptSaveRequest = z.infer<typeof StoreScriptSaveRequestSchema>;
export type StoreScriptSaveResponse = z.infer<typeof StoreScriptSaveResponseSchema>;
export type StoreScriptDeleteRequest = z.infer<typeof StoreScriptDeleteRequestSchema>;
export type StoreScriptDeleteResponse = z.infer<typeof StoreScriptDeleteResponseSchema>;
export type StoreVersionStepSaveRequest = z.infer<typeof StoreVersionStepSaveRequestSchema>;
export type StoreVersionStepSaveResponse = z.infer<typeof StoreVersionStepSaveResponseSchema>;
export type DesktopReleaseInspectRequest = z.infer<typeof DesktopReleaseInspectRequestSchema>;
export type DesktopReleaseInspectResponse = z.infer<typeof DesktopReleaseInspectResponseSchema>;
export type DesktopReleaseRunRequest = z.infer<typeof DesktopReleaseRunRequestSchema>;
export type DesktopReleaseRunResponse = z.infer<typeof DesktopReleaseRunResponseSchema>;
export type DesktopBuildTarget = z.infer<typeof DesktopBuildTargetSchema>;
export type DesktopBuildTargetStatus = z.infer<typeof DesktopBuildTargetStatusSchema>;
export type DesktopReleasePublish = z.infer<typeof DesktopReleasePublishSchema>;
export type DesktopSigningMode = z.infer<typeof DesktopSigningModeSchema>;
export type DesktopSigningStatus = z.infer<typeof DesktopSigningStatusSchema>;
export type DesktopReleaseDestination = z.infer<typeof DesktopReleaseDestinationSchema>;
export type WebProvider = z.infer<typeof WebProviderSchema>;
export type WebProviderStatus = z.infer<typeof WebProviderStatusSchema>;
export type WebReleaseInspectRequest = z.infer<typeof WebReleaseInspectRequestSchema>;
export type WebReleaseInspectResponse = z.infer<typeof WebReleaseInspectResponseSchema>;
export type WebTokenRequest = z.infer<typeof WebTokenRequestSchema>;
export type WebTokenResponse = z.infer<typeof WebTokenResponseSchema>;
export type WebInstallRequest = z.infer<typeof WebInstallRequestSchema>;
export type WebInstallResponse = z.infer<typeof WebInstallResponseSchema>;
export type WebRunRequest = z.infer<typeof WebRunRequestSchema>;
export type WebRunResponse = z.infer<typeof WebRunResponseSchema>;
export type ScreenshotScaffoldId = z.infer<typeof ScreenshotScaffoldIdSchema>;
export type StoreScaffoldInspectRequest = z.infer<typeof StoreScaffoldInspectRequestSchema>;
export type StoreScaffoldInspectResponse = z.infer<typeof StoreScaffoldInspectResponseSchema>;
export type StoreScaffoldWriteRequest = z.infer<typeof StoreScaffoldWriteRequestSchema>;
export type StoreScaffoldWriteResponse = z.infer<typeof StoreScaffoldWriteResponseSchema>;
export type ReleasePrerequisite = z.infer<typeof ReleasePrerequisiteSchema>;
export type ReleasePrerequisiteId = z.infer<typeof ReleasePrerequisiteIdSchema>;
export type ReleaseInstallRecipe = z.infer<typeof ReleaseInstallRecipeSchema>;
export type StorePlatform = z.infer<typeof StorePlatformSchema>;
export type AndroidRelease = z.infer<typeof AndroidReleaseSchema>;
export type AndroidReleaseInfo = z.infer<typeof AndroidReleaseInfoSchema>;
export type ReleaseSourceChoice = z.infer<typeof ReleaseSourceChoiceSchema>;
export type ReleaseStep = z.infer<typeof ReleaseStepSchema>;
export type ReleaseSourceState = z.infer<typeof ReleaseSourceStateSchema>;
export type StoreReleaseInspectRequest = z.infer<typeof StoreReleaseInspectRequestSchema>;
export type StoreReleaseInspectResponse = z.infer<typeof StoreReleaseInspectResponseSchema>;
export type StoreReleaseRunRequest = z.infer<typeof StoreReleaseRunRequestSchema>;
export type StoreReleaseRunResponse = z.infer<typeof StoreReleaseRunResponseSchema>;
