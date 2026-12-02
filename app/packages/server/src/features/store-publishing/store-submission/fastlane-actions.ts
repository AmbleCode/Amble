import type {
  FastlaneActionId,
  FastlaneActionParameters,
  FastlaneParameterName,
  StoreActionCatalogEntry,
  StoreActionGroup,
  StoreActionPlatform,
  StoreActionRisk,
  StoreTarget,
} from "@getpaseo/protocol/store-submission";
import { STORE_SUBMISSION_CODES, StoreSubmissionError } from "./errors.js";
import type { StoreSubmissionCommand } from "./types.js";

export type { FastlaneParameterName };

/**
 * Version of the curated registry. A client only understands the actions its build
 * shipped with; the host reports this so drift is visible (ADR-0021).
 */
export const FASTLANE_ACTIONS_REGISTRY_VERSION = 2;

export type FastlaneActionRisk = StoreActionRisk;

/** Whether the action reports a value or only that it finished. */
export type ActionResultKind = "status" | "value";

interface ActionMeta {
  readonly group: StoreActionGroup;
  readonly targets: readonly StoreTarget[];
  /** Overrides the action's runner platform for catalog filtering (`any` = store-agnostic). */
  readonly platform?: StoreActionPlatform;
  /** Enforced by the runner and advertised in the catalog from this one source. */
  readonly requiredParameters: readonly FastlaneParameterName[];
  /** Worst-case risk the action can reach with its parameters. */
  readonly catalogRisk: FastlaneActionRisk;
  /**
   * `value` when the action's purpose is to report something (a build number, a
   * credential check) rather than change the store. Only these may echo output.
   */
  readonly resultKind: ActionResultKind;
}

const ACTION_META: Record<FastlaneActionId, ActionMeta> = {
  "android.supply": {
    group: "Upload",
    targets: ["mobile"],
    requiredParameters: ["track", "releaseStatus"],
    catalogRisk: "irreversible",
    resultKind: "status",
  },
  "ios.deliver": {
    group: "Upload",
    targets: ["mobile"],
    requiredParameters: [],
    catalogRisk: "irreversible",
    resultKind: "status",
  },
  "ios.pilot": {
    group: "TestFlight",
    targets: ["mobile"],
    requiredParameters: [],
    catalogRisk: "irreversible",
    resultKind: "status",
  },
  "ios.precheck": {
    group: "Quality checks",
    targets: ["mobile"],
    requiredParameters: [],
    catalogRisk: "read-only",
    resultKind: "status",
  },
  "android.validate_credentials": {
    group: "Quality checks",
    targets: ["mobile"],
    requiredParameters: [],
    catalogRisk: "read-only",
    resultKind: "value",
  },
  "ios.match": {
    group: "Code signing",
    targets: ["mobile"],
    requiredParameters: [],
    catalogRisk: "reversible",
    resultKind: "status",
  },
  "ios.sigh": {
    group: "Code signing",
    targets: ["mobile"],
    requiredParameters: [],
    catalogRisk: "reversible",
    resultKind: "status",
  },
  "ios.cert": {
    group: "Code signing",
    targets: ["mobile"],
    requiredParameters: [],
    catalogRisk: "reversible",
    resultKind: "status",
  },
  "ios.pem": {
    group: "Code signing",
    targets: ["mobile"],
    requiredParameters: [],
    catalogRisk: "reversible",
    resultKind: "status",
  },
  "ios.snapshot": {
    group: "Screenshots",
    targets: ["mobile"],
    requiredParameters: [],
    catalogRisk: "reversible",
    resultKind: "status",
  },
  "android.screengrab": {
    group: "Screenshots",
    targets: ["mobile"],
    requiredParameters: [],
    catalogRisk: "reversible",
    resultKind: "status",
  },
  "screenshots.frame": {
    group: "Screenshots",
    targets: ["mobile"],
    // frameit reads no platform-specific context and runs on both stores.
    platform: "any",
    requiredParameters: [],
    catalogRisk: "reversible",
    resultKind: "status",
  },
  "ios.latest_testflight_build_number": {
    group: "Versioning",
    targets: ["mobile"],
    requiredParameters: [],
    catalogRisk: "read-only",
    resultKind: "value",
  },
  "android.track_version_codes": {
    group: "Versioning",
    targets: ["mobile"],
    requiredParameters: [],
    catalogRisk: "read-only",
    resultKind: "value",
  },
};

export type FastlaneCredentialKind =
  | "play-service-account"
  | "asc-api-key"
  | "signing-repo"
  | "match-password";

export interface FastlaneActionRequires {
  /** Credential files this action reads. Missing ones fail closed. */
  readonly credentials?: readonly FastlaneCredentialKind[];
  /** Needs a signed artifact path. */
  readonly artifact?: boolean;
  /** Needs a generated/committed native Android project. */
  readonly androidProject?: boolean;
  /** Needs the project's UI-test target and a simulator/emulator. */
  readonly testTargets?: boolean;
  /** Needs a signing repository (match). */
  readonly signingRepo?: boolean;
}

export interface FastlaneSigningRepo {
  readonly url: string;
  readonly branch: string;
}

export interface FastlaneActionContext {
  readonly appIdentifier: string;
  readonly artifactPath: string | null;
  readonly credentialsPaths: Partial<Record<FastlaneCredentialKind, string>>;
  /** Credential content for actions whose fastlane env var is a literal, not a path. */
  readonly secretValues: Partial<Record<FastlaneCredentialKind, string>>;
  readonly signingRepo: FastlaneSigningRepo | null;
  /** Host-created, private metadata directory for a requested changelog. */
  readonly metadataPath?: string;
}

export interface FastlaneAction {
  readonly id: FastlaneActionId;
  readonly platform: "ios" | "android";
  readonly label: string;
  readonly summary: string;
  readonly parameters: readonly FastlaneParameterName[];
  readonly requires: FastlaneActionRequires;
  /** Risk can depend on parameters (production submit is irreversible; a dry run is not). */
  risk(parameters: FastlaneActionParameters): FastlaneActionRisk;
  buildCommand(
    parameters: FastlaneActionParameters,
    context: FastlaneActionContext,
  ): StoreSubmissionCommand;
}

const ANDROID_CREDENTIAL = "play-service-account" as const;
const IOS_CREDENTIAL = "asc-api-key" as const;

function androidArtifactFlag(artifactPath: string): "--apk" | "--aab" {
  return artifactPath.toLowerCase().endsWith(".apk") ? "--apk" : "--aab";
}

function requiredCredential(context: FastlaneActionContext, kind: FastlaneCredentialKind): string {
  const path = context.credentialsPaths[kind];
  if (!path) {
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.missingRequirement,
      `This action needs the ${kind} credential file.`,
      "Connect the credential in the Publish wizard, then try again.",
    );
  }
  return path;
}

function requiredSecret(context: FastlaneActionContext, kind: FastlaneCredentialKind): string {
  const value = context.secretValues[kind];
  if (!value) {
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.missingRequirement,
      `This action needs the ${kind} value.`,
      "Connect the credential in the Publish wizard, then try again.",
    );
  }
  return value;
}

function requiredArtifact(context: FastlaneActionContext): string {
  if (!context.artifactPath) {
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.missingRequirement,
      "This action needs a signed build to upload.",
      "Build the store artifact first, then run the action.",
    );
  }
  return context.artifactPath;
}

function requiredSigningRepo(context: FastlaneActionContext): FastlaneSigningRepo {
  if (!context.signingRepo) {
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.missingRequirement,
      "This action needs a code-signing repository.",
      "Connect a certificates repository in the Publish wizard, then try again.",
    );
  }
  return context.signingRepo;
}

function pushIf(args: string[], condition: boolean, ...values: string[]): void {
  if (condition) args.push(...values);
}

const androidSupply: FastlaneAction = {
  id: "android.supply",
  platform: "android",
  label: "Upload to Google Play",
  summary: "Uploads the build to a Play track with the chosen release status.",
  parameters: ["track", "releaseStatus", "changelog", "locales"],
  requires: { credentials: [ANDROID_CREDENTIAL], artifact: true },
  risk: (parameters) =>
    parameters.track === "production" && parameters.releaseStatus !== "draft"
      ? "irreversible"
      : "reversible",
  buildCommand(parameters, context) {
    const artifactPath = requiredArtifact(context);
    const args = [
      "supply",
      androidArtifactFlag(artifactPath),
      artifactPath,
      "--package_name",
      context.appIdentifier,
      "--track",
      parameters.track ?? "internal",
      "--release_status",
      parameters.releaseStatus ?? "draft",
    ];
    args.push(
      "--skip_upload_metadata",
      "true",
      "--skip_upload_images",
      "true",
      "--skip_upload_screenshots",
      "true",
      "--skip_upload_changelogs",
      context.metadataPath ? "false" : "true",
    );
    if (context.metadataPath) args.push("--metadata_path", context.metadataPath);
    return {
      command: "fastlane",
      args,
      env: { SUPPLY_JSON_KEY: requiredCredential(context, ANDROID_CREDENTIAL) },
    };
  },
};

const iosDeliver: FastlaneAction = {
  id: "ios.deliver",
  platform: "ios",
  label: "Upload to App Store Connect",
  summary: "Uploads the .ipa with metadata and screenshots, optionally submitting for review.",
  parameters: [
    "submitForReview",
    "automaticRelease",
    "phasedRelease",
    "uploadMetadata",
    "uploadScreenshots",
    "changelog",
    "locales",
  ],
  requires: { credentials: [IOS_CREDENTIAL], artifact: true },
  risk: (parameters) => (parameters.submitForReview ? "irreversible" : "reversible"),
  buildCommand(parameters, context) {
    const args = [
      "deliver",
      "--app_identifier",
      context.appIdentifier,
      "--ipa",
      requiredArtifact(context),
      "--api_key_path",
      requiredCredential(context, IOS_CREDENTIAL),
      "--force",
      "--precheck_include_in_app_purchases",
      "false",
    ];
    if (!parameters.uploadScreenshots) args.push("--skip_screenshots");
    if (!parameters.uploadMetadata && !context.metadataPath) args.push("--skip_metadata");
    if (context.metadataPath) args.push("--metadata_path", context.metadataPath);
    pushIf(args, Boolean(parameters.submitForReview), "--submit_for_review");
    pushIf(args, Boolean(parameters.automaticRelease), "--automatic_release");
    pushIf(args, Boolean(parameters.phasedRelease), "--phased_release");
    return { command: "fastlane", args, env: {} };
  },
};

const iosPilot: FastlaneAction = {
  id: "ios.pilot",
  platform: "ios",
  label: "Distribute to TestFlight",
  summary:
    "Uploads the build to TestFlight. Groups distribute to external testers and may submit Beta App Review.",
  parameters: ["changelog", "groups"],
  requires: { credentials: [IOS_CREDENTIAL], artifact: true },
  risk: (parameters) => (parameters.groups?.length ? "irreversible" : "reversible"),
  buildCommand(parameters, context) {
    const args = [
      "pilot",
      "--app_identifier",
      context.appIdentifier,
      "--ipa",
      requiredArtifact(context),
      "--api_key_path",
      requiredCredential(context, IOS_CREDENTIAL),
    ];
    pushIf(args, Boolean(parameters.changelog), "--changelog", parameters.changelog ?? "");
    if (parameters.groups?.length)
      args.push("--groups", parameters.groups.join(","), "--distribute_external", "true");
    return { command: "fastlane", args, env: {} };
  },
};

const iosPrecheck: FastlaneAction = {
  id: "ios.precheck",
  platform: "ios",
  label: "Run precheck",
  summary: "Checks App Store metadata before submission.",
  parameters: [],
  requires: { credentials: [IOS_CREDENTIAL] },
  risk: () => "read-only",
  buildCommand(_parameters, context) {
    return {
      command: "fastlane",
      args: [
        "precheck",
        "--app_identifier",
        context.appIdentifier,
        "--api_key_path",
        requiredCredential(context, IOS_CREDENTIAL),
        "--include_in_app_purchases",
        "false",
      ],
      env: {},
    };
  },
};

const iosSnapshot: FastlaneAction = {
  id: "ios.snapshot",
  platform: "ios",
  label: "Capture iOS screenshots",
  summary: "Runs the project's UI tests and captures localized screenshots.",
  parameters: ["locales", "devices"],
  requires: { testTargets: true },
  risk: () => "reversible",
  buildCommand(parameters) {
    const args = ["snapshot"];
    pushIf(
      args,
      Boolean(parameters.locales?.length),
      "--languages",
      (parameters.locales ?? []).join(","),
    );
    pushIf(
      args,
      Boolean(parameters.devices?.length),
      "--devices",
      (parameters.devices ?? []).join(","),
    );
    return { command: "fastlane", args, env: {} };
  },
};

const androidScreengrab: FastlaneAction = {
  id: "android.screengrab",
  platform: "android",
  label: "Capture Android screenshots",
  summary: "Runs the project's instrumentation tests and captures screenshots.",
  parameters: ["locales"],
  requires: { testTargets: true, androidProject: true },
  risk: () => "reversible",
  buildCommand(parameters, context) {
    const args = ["screengrab", "--app_package_name", context.appIdentifier];
    pushIf(
      args,
      Boolean(parameters.locales?.length),
      "--locales",
      (parameters.locales ?? []).join(","),
    );
    return { command: "fastlane", args, env: {} };
  },
};

const screenshotsFrame: FastlaneAction = {
  id: "screenshots.frame",
  platform: "ios",
  label: "Frame screenshots",
  summary: "Adds device frames around captured screenshots.",
  parameters: ["screenshotPlatform"],
  requires: {},
  risk: () => "reversible",
  buildCommand(parameters) {
    const android = parameters.screenshotPlatform === "android";
    return {
      command: "fastlane",
      args: [
        "run",
        "frame_screenshots",
        `path:./${android ? "fastlane/metadata/android" : "fastlane/screenshots"}`,
        `use_platform:${android ? "ANDROID" : "IOS"}`,
      ],
      env: {},
    };
  },
};

const iosMatch: FastlaneAction = {
  id: "ios.match",
  platform: "ios",
  label: "Sync code signing",
  summary: "Syncs certificates and provisioning profiles from your signing repository.",
  parameters: [],
  requires: { credentials: ["match-password"], signingRepo: true },
  risk: () => "reversible",
  buildCommand(_parameters, context) {
    const repo = requiredSigningRepo(context);
    return {
      command: "fastlane",
      args: [
        "match",
        "appstore",
        "--app_identifier",
        context.appIdentifier,
        "--git_url",
        repo.url,
        "--git_branch",
        repo.branch,
      ],
      env: { MATCH_PASSWORD: requiredSecret(context, "match-password") },
    };
  },
};

const iosSigh: FastlaneAction = {
  id: "ios.sigh",
  platform: "ios",
  label: "Get provisioning profile",
  summary: "Creates or downloads the app's provisioning profile.",
  parameters: [],
  requires: { credentials: [IOS_CREDENTIAL] },
  risk: () => "reversible",
  buildCommand(_parameters, context) {
    return {
      command: "fastlane",
      args: [
        "sigh",
        "--app_identifier",
        context.appIdentifier,
        "--api_key_path",
        requiredCredential(context, IOS_CREDENTIAL),
      ],
      env: {},
    };
  },
};

const iosCert: FastlaneAction = {
  id: "ios.cert",
  platform: "ios",
  label: "Get signing certificate",
  summary: "Creates or downloads the app's signing certificate.",
  parameters: [],
  requires: { credentials: [IOS_CREDENTIAL] },
  risk: () => "reversible",
  buildCommand(_parameters, context) {
    return {
      command: "fastlane",
      args: ["cert", "--api_key_path", requiredCredential(context, IOS_CREDENTIAL)],
      env: {},
    };
  },
};

const iosPem: FastlaneAction = {
  id: "ios.pem",
  platform: "ios",
  label: "Get push certificate",
  summary: "Creates or renews the push notification certificate.",
  parameters: [],
  requires: {},
  risk: () => "reversible",
  buildCommand(_parameters, context) {
    return {
      command: "fastlane",
      // pem needs an Apple ID session; it does not accept App Store Connect API keys.
      args: ["pem", "--app_identifier", context.appIdentifier],
      env: {},
    };
  },
};

const androidValidateCredentials: FastlaneAction = {
  id: "android.validate_credentials",
  platform: "android",
  label: "Validate Play credentials",
  summary: "Checks the Play service-account JSON before an upload.",
  parameters: [],
  requires: { credentials: [ANDROID_CREDENTIAL] },
  risk: () => "read-only",
  buildCommand(_parameters, context) {
    return {
      command: "fastlane",
      args: [
        "run",
        "validate_play_store_json_key",
        `json_key:${requiredCredential(context, ANDROID_CREDENTIAL)}`,
      ],
      env: { SUPPLY_JSON_KEY: requiredCredential(context, ANDROID_CREDENTIAL) },
    };
  },
};

const iosLatestTestflightBuildNumber: FastlaneAction = {
  id: "ios.latest_testflight_build_number",
  platform: "ios",
  label: "Read the latest TestFlight build",
  summary: "Reads the most recent TestFlight build number for the app.",
  parameters: [],
  requires: { credentials: [IOS_CREDENTIAL] },
  risk: () => "read-only",
  buildCommand(_parameters, context) {
    return {
      command: "fastlane",
      args: [
        "run",
        "latest_testflight_build_number",
        `app_identifier:${context.appIdentifier}`,
        `api_key_path:${requiredCredential(context, IOS_CREDENTIAL)}`,
      ],
      env: {},
    };
  },
};

const androidTrackVersionCodes: FastlaneAction = {
  id: "android.track_version_codes",
  platform: "android",
  label: "Read Play track version codes",
  summary: "Reads the version codes already used on a Play track.",
  parameters: ["track"],
  requires: { credentials: [ANDROID_CREDENTIAL] },
  risk: () => "read-only",
  buildCommand(parameters, context) {
    return {
      command: "fastlane",
      args: [
        "run",
        "google_play_track_version_codes",
        `package_name:${context.appIdentifier}`,
        `track:${parameters.track ?? "internal"}`,
        `json_key:${requiredCredential(context, ANDROID_CREDENTIAL)}`,
      ],
      env: { SUPPLY_JSON_KEY: requiredCredential(context, ANDROID_CREDENTIAL) },
    };
  },
};

const ACTIONS: Record<FastlaneActionId, FastlaneAction> = {
  "android.supply": androidSupply,
  "ios.deliver": iosDeliver,
  "ios.pilot": iosPilot,
  "ios.precheck": iosPrecheck,
  "ios.snapshot": iosSnapshot,
  "android.screengrab": androidScreengrab,
  "screenshots.frame": screenshotsFrame,
  "ios.match": iosMatch,
  "ios.sigh": iosSigh,
  "ios.cert": iosCert,
  "ios.pem": iosPem,
  "android.validate_credentials": androidValidateCredentials,
  "ios.latest_testflight_build_number": iosLatestTestflightBuildNumber,
  "android.track_version_codes": androidTrackVersionCodes,
};

export function listFastlaneActions(): FastlaneAction[] {
  return Object.values(ACTIONS);
}

export function getFastlaneAction(id: string): FastlaneAction {
  const action = Object.hasOwn(ACTIONS, id) ? ACTIONS[id as FastlaneActionId] : undefined;
  if (!action) {
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.unknownAction,
      "That publish action is not one Amble runs.",
      "Pick an action from the list the host advertises, then try again.",
    );
  }
  return action;
}

/**
 * Reject a parameter the action does not read. The client never sends a command; this
 * keeps the allowed input surface exactly as wide as the declared parameters.
 */
export function assertDeclaredParameters(
  action: FastlaneAction,
  parameters: FastlaneActionParameters,
): void {
  for (const key of Object.keys(parameters)) {
    if (!action.parameters.includes(key as FastlaneParameterName)) {
      throw new StoreSubmissionError(
        STORE_SUBMISSION_CODES.undeclaredParameter,
        `${action.label} does not accept the "${key}" option.`,
        "Reload the Publish wizard so it matches this host, then try again.",
      );
    }
  }
}

function missingParameterError(action: FastlaneAction, name: FastlaneParameterName): never {
  throw new StoreSubmissionError(
    STORE_SUBMISSION_CODES.missingParameter,
    `${action.label} needs the "${name}" option.`,
    "Fill in the missing option in the Publish wizard, then try again.",
  );
}

/**
 * The catalog the host advertises, derived from the same registry the runner uses.
 * `unmetById` is what this project still needs per action; an action with no entry
 * sends no `unmet` field at all, so a client never reads absence as readiness.
 */
export function listFastlaneActionCatalog(
  unmetById?: Readonly<Partial<Record<FastlaneActionId, string>>>,
): StoreActionCatalogEntry[] {
  const entries: StoreActionCatalogEntry[] = [];
  for (const action of listFastlaneActions()) {
    const meta = ACTION_META[action.id];
    const entry: StoreActionCatalogEntry = {
      id: action.id,
      targets: [...meta.targets],
      platform: meta.platform ?? action.platform,
      group: meta.group,
      label: action.label,
      summary: action.summary,
      parameters: [...action.parameters],
      requiredParameters: [...meta.requiredParameters],
      risk: meta.catalogRisk,
    };
    const unmet = unmetById?.[action.id];
    if (unmet) entry.unmet = unmet;
    entries.push(entry);
  }
  return entries;
}

/** A reported value has to be short enough to be a value, and safe to show. */
const MAX_REPORTED_VALUE_LENGTH = 200;

/** Key material fastlane or a store would never print in answer to these questions. */
const KEY_MATERIAL = /-----BEGIN|PRIVATE KEY|^AIza|eyJ[A-Za-z0-9_-]{10,}|[A-Za-z0-9+/]{40,}={0,2}/m;

/**
 * fastlane prints a long log; the answer a reporting action produced is its last
 * non-empty line. Output that carries key material, or a last line too long to be a
 * value, is dropped rather than shortened: no number is better than a wrong one, and
 * the client renders the outcome honestly either way.
 */
export function summarizeActionValue(id: FastlaneActionId, stdout: string): string | undefined {
  if (ACTION_META[id].resultKind !== "value") return undefined;
  if (KEY_MATERIAL.test(stdout)) return undefined;
  const lines = stdout
    .split("\n")
    .map((line) =>
      line.replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g"), "").trim(),
    )
    .filter((line) => line.length > 0);
  const last = lines[lines.length - 1];
  if (!last || last.length > MAX_REPORTED_VALUE_LENGTH) return undefined;
  if (id === "android.validate_credentials") {
    if (
      lines.some((line) =>
        /Result: true\s*$|Your key is valid|Successfully established connection/i.test(line),
      )
    )
      return "Your key is valid";
    if (lines.some((line) => /Result: false\s*$/i.test(line)))
      return "The store key could not be validated.";
    return undefined;
  }
  const valuePattern =
    id === "android.track_version_codes" ? /^(?:\[\s*\d+(?:\s*,\s*\d+)*\s*\]|\[\s*\])$/ : /^\d+$/;
  // `fastlane run` prints the returned value before its final timing summary.
  for (const line of lines.toReversed()) {
    const value = line.replace(/^.*?Result:\s*/, "");
    if (valuePattern.test(value) && value.length <= MAX_REPORTED_VALUE_LENGTH) return value;
  }
  return undefined;
}

/**
 * Validate an action request before any host probe runs. The session calls this
 * before resolving context, so an undeclared or missing parameter never starts a
 * process (P43-SEC-04).
 */
export function validateFastlaneActionRequest(
  action: FastlaneAction,
  parameters: FastlaneActionParameters,
): void {
  assertDeclaredParameters(action, parameters);
  if (
    parameters.locales?.some((locale) => !/^[a-zA-Z]{2,3}(?:[-_][a-zA-Z0-9]{2,8})*$/.test(locale))
  )
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.undeclaredParameter,
      "Use valid locale codes such as en-US or fr-FR.",
    );
  if (action.id === "ios.deliver" && parameters.uploadMetadata && parameters.changelog)
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.undeclaredParameter,
      "Use release_notes.txt in project metadata when Upload metadata is selected.",
    );
  if (action.id === "ios.pilot" && parameters.groups?.length && !parameters.changelog?.trim())
    missingParameterError(action, "changelog");
  for (const name of ACTION_META[action.id].requiredParameters) {
    if (parameters[name] === undefined) missingParameterError(action, name);
  }
}

/** Validate the action's required parameters and return its fixed command. */
export function buildFastlaneActionCommand(
  action: FastlaneAction,
  parameters: FastlaneActionParameters,
  context: FastlaneActionContext,
): StoreSubmissionCommand {
  validateFastlaneActionRequest(action, parameters);
  return action.buildCommand(parameters, context);
}
