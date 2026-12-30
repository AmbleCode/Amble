import { planRelease, type ReleasePlan } from "./release.js";
import { buildReleasePrerequisites } from "./prerequisites.js";
import type { OwnerPublishConfig } from "./owner-scripts.js";
import {
  readPublishPrebuild,
  readPublishVersionBump,
  versionBumpBlocker,
} from "./publish-scripts.js";
import type { FastlaneCredentialKind, FastlaneSigningRepo } from "./fastlane-actions.js";
import { resolveFastlane } from "./fastlane-toolchain.js";
import { hasNativeAndroidProject, hasNativeIosProject } from "./screenshot-requirements.js";
import type {
  AndroidReleaseInfo,
  ReleasePrerequisite,
  ReleaseSourceState,
  StorePlatform,
} from "@getpaseo/protocol/store-submission";
import type { AndroidRelease } from "./types.js";
import { findStoreFile, readStoreFile, STORE_GIT_EXCLUDES } from "./store-paths.js";
import { findExecutableOnPath, probeToolchainOnce } from "./toolchain-probe.js";

export interface StoreReleaseCommandResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  /** Spawn failures only; process exit text is never used to infer a missing tool. */
  errorCode?: string;
}

export interface StoreReleaseEnvironment {
  run(
    command: string,
    args: string[],
    cwd?: string,
    envOverlay?: Record<string, string | undefined>,
    /** Omitted for build and release commands, which get the full release budget. */
    timeoutMs?: number,
  ): Promise<StoreReleaseCommandResult>;
  readTextFile(path: string): string | null;
  exists(path: string): boolean;
  env: Record<string, string | undefined>;
  join(...parts: string[]): string;
  /** Credential writing is optional so read-only probes and tests can omit it. */
  ensureDir?(path: string): void;
  writeTextFile?(path: string, content: string): void;
  writeStoreCredential?(cwd: string, fileName: string, content: string): void;
  /** Exclusive creation for starter files; fails if another writer wins the race. */
  createTextFile?(path: string, content: string): void;
  /** Resolves symlinks and junctions; null when the path does not exist. */
  realPath?(path: string): string | null;
  /** The Owner's saved publish scripts for this folder (ADR-0324). */
  ownerPublishConfig?(cwd: string): OwnerPublishConfig;
  createTemporaryDir?(): string;
  removeTemporaryDir?(path: string): void;
  /** Host facts the desktop and web targets use when the environment provides them. */
  platform?: NodeJS.Platform;
  homeDir?: string;
  readDir?: (path: string) => string[];
  fileSize?: (path: string) => number | null;
  fileMtime?: (path: string) => number | null;
}

export interface StoreReleaseInspectInput {
  cwd: string;
  platform: StorePlatform;
  sourceChoice: "push-uncommitted" | "current-tree" | "branch";
  /** The branch to release from when `sourceChoice` is `branch`. */
  branch?: string;
  androidRelease?: AndroidRelease;
  /** Explicit permission to evaluate project configuration for this inspection only. */
  allowProjectCode?: true;
}

/**
 * The budget for a read-only probe, as opposed to a build or upload.
 *
 * These run `git --version`, `java -version` and similar host tools to
 * answer "is this machine ready". They shared the 30-minute release timeout, so one
 * wedged probe could hold `publish.store.inspect` and `publish.store.actions.list` open
 * for half an hour instead of reporting the requirement as unmet. A probe that misses
 * this budget reads exactly like a probe of a tool that is not installed, which is the
 * answer the wizard already knows how to render.
 */
export const PROBE_TIMEOUT_MS = 15_000;

/** Run one read-only probe under {@link PROBE_TIMEOUT_MS}. */
export function probeReleaseEnvironment(
  env: StoreReleaseEnvironment,
  command: string,
  args: string[],
  cwd?: string,
  envOverlay?: Record<string, string | undefined>,
): Promise<StoreReleaseCommandResult> {
  return env.run(command, args, cwd, envOverlay, PROBE_TIMEOUT_MS);
}

/** A read-only probe of an installed tool (Java, Ruby, Xcode): asked once, not on every inspection. */
export function probeToolchain(
  env: StoreReleaseEnvironment,
  command: string,
  args: string[],
): Promise<StoreReleaseCommandResult> {
  return probeToolchainOnce(env, `${command}\u0000${args.join("\u0000")}`, () =>
    probeReleaseEnvironment(env, command, args),
  );
}

/**
 * Whether fastlane is installed. Asking it for its version starts Ruby and loads its gems, which takes
 * three seconds on a fast machine and has taken the whole probe budget on a busy one, only to answer
 * whether the file exists. A fastlane found on the PATH (or Amble's bundled copy) is installed; one
 * that is not found there is still run once, because the host adds well-known tool folders to the
 * PATH of the commands it starts.
 */
async function probeFastlane(
  env: StoreReleaseEnvironment,
  fastlane: { command: string; env: Record<string, string>; bundled: boolean },
  cwd: string,
): Promise<StoreReleaseCommandResult> {
  const found = fastlane.bundled
    ? env.exists(fastlane.command)
    : findExecutableOnPath(env, fastlane.command);
  if (found) return { ok: true, stdout: "", stderr: "" };
  return probeToolchainOnce(env, `fastlane\u0000${fastlane.command}`, () =>
    env.run(fastlane.command, ["--version"], cwd, fastlane.env, PROBE_TIMEOUT_MS),
  );
}

/** Whether a Release tools action has a fastlane to run: the bundled copy or an installed one. */
export async function isFastlaneAvailable(
  env: StoreReleaseEnvironment,
  cwd: string,
): Promise<boolean> {
  const fastlane = resolveFastlane({
    env: env.env,
    exists: env.exists,
    join: env.join,
    hostPlatform: env.platform ?? process.platform,
  });
  return (await probeFastlane(env, fastlane, cwd)).ok;
}

export interface StoreReleaseInspectResult {
  platform: StorePlatform;
  status: "ready" | "manual";
  reason: string | null;
  nextStep: string | null;
  confirmLabel: string | null;
  steps: { id: "push" | "checkout" | "build" | "submit"; title: string; detail: string }[];
  source: ReleaseSourceState;
  prerequisites: ReleasePrerequisite[];
  release?: AndroidReleaseInfo;
  configurationExecutionRequired?: boolean;
}

interface StaticAndroidMetadata {
  appIdentifier: string | null;
  versionName: string | null;
  versionCode: number | null;
}

function boundedString(value: unknown): string | null {
  return typeof value === "string" && value.length <= 200 ? value : null;
}

function boundedVersionCode(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function parseStaticAndroidMetadata(
  raw: string | null,
  resolvedAppIdentifier: string | null,
): StaticAndroidMetadata {
  if (!raw) return { appIdentifier: resolvedAppIdentifier, versionName: null, versionCode: null };
  try {
    const parsed = JSON.parse(raw) as {
      expo?: { android?: { package?: unknown; versionCode?: unknown }; version?: unknown };
    };
    const expo = parsed.expo ?? {};
    return {
      appIdentifier: resolvedAppIdentifier ?? boundedString(expo.android?.package),
      versionName: boundedString(expo.version),
      versionCode: boundedVersionCode(expo.android?.versionCode),
    };
  } catch {
    // Dynamic or malformed config is unknown; never evaluate project code for metadata.
    return { appIdentifier: resolvedAppIdentifier, versionName: null, versionCode: null };
  }
}

function readStaticAndroidReleaseInfo(
  env: StoreReleaseEnvironment,
  cwd: string,
  requested: AndroidRelease,
  versionCodeWillIncrement: boolean,
  resolvedAppIdentifier: string | null,
  metadataAvailable = true,
): AndroidReleaseInfo {
  const metadata = parseStaticAndroidMetadata(
    metadataAvailable ? env.readTextFile(env.join(cwd, "app.json")) : null,
    resolvedAppIdentifier,
  );
  return {
    ...requested,
    appIdentifier:
      metadataAvailable && metadata.appIdentifier && metadata.appIdentifier.length <= 200
        ? metadata.appIdentifier
        : null,
    versionName: metadataAvailable ? metadata.versionName : null,
    versionCode: metadataAvailable ? metadata.versionCode : null,
    versionCodeWillIncrement: metadataAvailable && versionCodeWillIncrement,
  };
}

async function readGitState(
  env: StoreReleaseEnvironment,
  cwd: string,
): Promise<ReleaseSourceState & { remote: string | null; conflicted?: boolean }> {
  const [branchResult, branchesResult, remoteUrlResult] = await Promise.all([
    probeReleaseEnvironment(env, "git", ["rev-parse", "--abbrev-ref", "HEAD"], cwd),
    probeReleaseEnvironment(env, "git", ["branch", "-a", "--format=%(refname:short)"], cwd),
    probeReleaseEnvironment(env, "git", ["remote", "get-url", "origin"], cwd),
  ]);
  const branch = branchResult.ok ? branchResult.stdout.trim() || null : null;
  // Branches and the GitHub remote are read even when HEAD is detached, so the wizard
  // can still offer a branch to release from.
  const branchNames = branchesResult.ok
    ? [
        ...new Set(
          branchesResult.stdout
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean),
        ),
      ]
        .filter((name) => name !== "HEAD")
        .slice(0, 500)
    : [];
  const githubConnected =
    remoteUrlResult.ok && /github\.com[:/]/i.test(remoteUrlResult.stdout.trim());
  if (!branch || branch === "HEAD") {
    return {
      branch: null,
      remote: null,
      dirty: false,
      unpushed: 0,
      githubConnected,
      branches: branchNames,
    };
  }
  // Exclude `.amble/` and `.lyre/` so a credentials-only change never reads as "dirty" and the
  // push step can never commit an empty tree.
  const [statusResult, aheadResult, remoteResult, conflictResult] = await Promise.all([
    probeReleaseEnvironment(
      env,
      "git",
      ["status", "--porcelain", "--", ".", ...STORE_GIT_EXCLUDES],
      cwd,
    ),
    probeReleaseEnvironment(env, "git", ["rev-list", "--count", "@{u}..HEAD"], cwd),
    probeReleaseEnvironment(env, "git", ["remote"], cwd),
    probeReleaseEnvironment(
      env,
      "git",
      ["diff", "--cached", "--name-only", "--no-relative", "--diff-filter=U", "--"],
      cwd,
    ),
  ]);
  const unpushed = aheadResult.ok ? Number.parseInt(aheadResult.stdout.trim(), 10) : Number.NaN;
  const remote = remoteResult.ok
    ? (remoteResult.stdout
        .split("\n")
        .map((line) => line.trim())
        .find(Boolean) ?? null)
    : null;
  return {
    branch,
    remote,
    dirty: statusResult.ok && statusResult.stdout.trim().length > 0,
    unpushed: Number.isFinite(unpushed) && unpushed > 0 ? unpushed : 0,
    conflicted: conflictResult.ok && conflictResult.stdout.trim().length > 0,
    githubConnected,
    branches: branchNames,
  };
}

interface ExpoIdentityConfig {
  android?: { package?: unknown };
  ios?: { bundleIdentifier?: unknown };
  expo?: ExpoIdentityConfig;
}

/** Identity resolution accepts both the raw config and the `{ expo }` app.json wrapper. */
function pickAppIdentifier(parsed: ExpoIdentityConfig, platform: StorePlatform): string | null {
  const expo = parsed.expo ?? parsed;
  const android =
    typeof expo.android?.package === "string" && expo.android.package.length > 0
      ? expo.android.package
      : null;
  const ios =
    typeof expo.ios?.bundleIdentifier === "string" && expo.ios.bundleIdentifier.length > 0
      ? expo.ios.bundleIdentifier
      : null;
  // Prefer the identifier for the store being published to; the other identity is a
  // better answer than none, but it cannot produce a valid upload for this platform.
  return platform === "android" ? (android ?? ios) : (ios ?? android);
}

function parseExpoConfig(raw: string): ExpoIdentityConfig | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const value = JSON.parse(raw.slice(start, end + 1));
    return typeof value === "object" && value !== null ? (value as ExpoIdentityConfig) : null;
  } catch {
    return null;
  }
}

export function hasDynamicExpoConfig(env: StoreReleaseEnvironment, cwd: string): boolean {
  return ["app.config.js", "app.config.ts"].some((file) => env.exists(env.join(cwd, file)));
}

/** Static checks never load executable config or invoke a project dependency. */
export async function readExpoConfigDocument(
  env: StoreReleaseEnvironment,
  cwd: string,
  options: { allowProjectCode?: boolean } = {},
): Promise<ExpoIdentityConfig | null> {
  if (!options.allowProjectCode) {
    if (hasDynamicExpoConfig(env, cwd)) return null;
    const raw = env.readTextFile(env.join(cwd, "app.json"));
    if (!raw) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as ExpoIdentityConfig)
        : null;
    } catch {
      return null;
    }
  }
  const resolved = await probeReleaseEnvironment(
    env,
    "npx",
    ["--no-install", "expo", "config", "--json", "--type", "public"],
    cwd,
  );
  if (!resolved.ok) return null;
  return parseExpoConfig(resolved.stdout);
}

/** Pick one store's identifier out of an already-read Expo config document. */
export function resolveAppIdentifierFromDocument(
  env: StoreReleaseEnvironment,
  cwd: string,
  platform: StorePlatform,
  document: ExpoIdentityConfig | null,
): string | null {
  if (document) {
    const identifier = pickAppIdentifier(document, platform);
    if (identifier) return identifier;
  }
  // app.config.js/ts can override every static value, so app.json is not proof.
  if (hasDynamicExpoConfig(env, cwd)) return null;
  const raw = env.readTextFile(env.join(cwd, "app.json"));
  if (!raw) return null;
  const parsed = parseExpoConfig(raw);
  return parsed ? pickAppIdentifier(parsed, platform) : null;
}

/**
 * Read static identity by default. Only an explicitly approved execution may ask
 * Expo to evaluate project code, the same way a build does.
 */
export async function resolveAppIdentifier(
  env: StoreReleaseEnvironment,
  cwd: string,
  platform: StorePlatform,
  options: { allowProjectCode?: boolean } = {},
): Promise<string | null> {
  return resolveAppIdentifierFromDocument(
    env,
    cwd,
    platform,
    await readExpoConfigDocument(env, cwd, options),
  );
}

function androidArtifactPath(env: StoreReleaseEnvironment, cwd: string): string | null {
  if (!hasNativeAndroidProject(env, cwd)) return null;
  return expectedAndroidArtifactPath(env, cwd);
}

/**
 * The path a Gradle `bundleRelease` writes to. A build-and-upload release
 * prebuilds the native project and builds this file, so its absence at plan
 * time is normal; only upload-only callers require an existing file.
 */
function expectedAndroidArtifactPath(env: StoreReleaseEnvironment, cwd: string): string {
  return env.join(
    cwd,
    "android",
    "app",
    "build",
    "outputs",
    "bundle",
    "release",
    "app-release.aab",
  );
}

const IOS_ARTIFACT_CANDIDATES = [
  ["build", "app.ipa"],
  ["build", "app-release.ipa"],
  ["ios", "build", "app.ipa"],
] as const;

/** An existing signed .ipa, for upload-only callers that did not build here. */
function iosArtifactPath(env: StoreReleaseEnvironment, cwd: string): string | null {
  for (const parts of IOS_ARTIFACT_CANDIDATES) {
    const candidate = env.join(cwd, ...parts);
    if (env.exists(candidate)) return candidate;
  }
  return null;
}

/**
 * The path `build_app` writes to. A build-and-upload release produces this file,
 * so its absence at plan time is normal; only upload-only callers require it.
 */
function expectedIosArtifactPath(env: StoreReleaseEnvironment, cwd: string): string {
  return env.join(cwd, "build", "app.ipa");
}

/** Xcode and its command line tools are required to archive and sign an iOS build. */
async function detectIosToolchain(env: StoreReleaseEnvironment): Promise<boolean> {
  if (process.platform !== "darwin") return false;
  const result = await probeToolchain(env, "xcodebuild", ["-version"]);
  return result.ok;
}

const CREDENTIAL_ENV_KEYS = {
  android: "SUPPLY_JSON_KEY",
  ios: "ASC_API_KEY_PATH",
} as const;

const CREDENTIAL_FILE_NAMES = {
  android: "play-service-account.json",
  ios: "asc-api-key.json",
} as const;

/**
 * Credentials are host-local files. Set the fastlane environment variable, or place
 * the file under `.amble/store/` in the project. Nothing else is trusted.
 */
function resolveCredentialsPath(
  env: StoreReleaseEnvironment,
  cwd: string,
  platform: StorePlatform,
): string | null {
  const fromEnv = env.env[CREDENTIAL_ENV_KEYS[platform]];
  if (fromEnv && env.exists(fromEnv)) return fromEnv;
  return findStoreFile(env, cwd, CREDENTIAL_FILE_NAMES[platform]);
}

const ACTION_CREDENTIAL_FILES: Record<
  FastlaneCredentialKind,
  { fileName: string; envKey: string }
> = {
  "play-service-account": { fileName: "play-service-account.json", envKey: "SUPPLY_JSON_KEY" },
  "asc-api-key": { fileName: "asc-api-key.json", envKey: "ASC_API_KEY_PATH" },
  "match-password": { fileName: "match-password", envKey: "MATCH_PASSWORD" },
  "signing-repo": { fileName: "signing-repo.json", envKey: "SIGNING_REPO_PATH" },
};

function resolveCredentialFileForKind(
  env: StoreReleaseEnvironment,
  cwd: string,
  kind: FastlaneCredentialKind,
): string | null {
  const spec = ACTION_CREDENTIAL_FILES[kind];
  const fromEnv = env.env[spec.envKey];
  if (fromEnv && env.exists(fromEnv)) return fromEnv;
  return findStoreFile(env, cwd, spec.fileName);
}

export interface StoreActionContext {
  appIdentifier: string | null;
  artifactPath: string | null;
  credentialsPaths: Partial<Record<FastlaneCredentialKind, string>>;
  /** Content of credential kinds fastlane takes as a literal value, not a path. */
  secretValues: Partial<Record<FastlaneCredentialKind, string>>;
  signingRepo: FastlaneSigningRepo | null;
}

/**
 * Gather the facts a registry action needs. Credentials are host-local files, so this
 * only ever returns paths; the action builds the command and the session runs it.
 * The signing repository config and the match password content are read here; `match`
 * fails closed when either is missing, and never passes the credential path as the password.
 */
export async function resolveActionContext(
  env: StoreReleaseEnvironment,
  cwd: string,
  platform: StorePlatform,
  /**
   * An identifier the caller already resolved; a shared document answers both stores.
   */
  appIdentifier?: string | null,
): Promise<StoreActionContext> {
  const resolvedAppIdentifier =
    appIdentifier === undefined ? await resolveAppIdentifier(env, cwd, platform) : appIdentifier;
  const artifactPath =
    platform === "android" ? androidArtifactPath(env, cwd) : iosArtifactPath(env, cwd);
  const credentialsPaths: Partial<Record<FastlaneCredentialKind, string>> = {};
  for (const kind of Object.keys(ACTION_CREDENTIAL_FILES) as FastlaneCredentialKind[]) {
    const path = resolveCredentialFileForKind(env, cwd, kind);
    if (path) credentialsPaths[kind] = path;
  }
  const secretValues: Partial<Record<FastlaneCredentialKind, string>> = {};
  const matchPasswordPath = credentialsPaths["match-password"];
  if (matchPasswordPath) {
    const content = env.readTextFile(matchPasswordPath);
    if (content !== null && content.trim().length > 0) {
      secretValues["match-password"] = content.trim();
    }
  }
  return {
    appIdentifier: resolvedAppIdentifier,
    artifactPath,
    credentialsPaths,
    secretValues,
    signingRepo: readSigningRepo(env, cwd),
  };
}

function readSigningRepo(env: StoreReleaseEnvironment, cwd: string): FastlaneSigningRepo | null {
  const raw = readStoreFile(env, cwd, "signing-repo.json");
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { url?: unknown; branch?: unknown };
    const url = typeof parsed.url === "string" ? parsed.url.trim() : "";
    const branch = typeof parsed.branch === "string" ? parsed.branch.trim() : "";
    return url.length > 0 && branch.length > 0 ? { url, branch } : null;
  } catch {
    return null;
  }
}

async function detectAndroidToolchain(env: StoreReleaseEnvironment): Promise<boolean> {
  const hasSdk = Boolean(env.env.ANDROID_HOME || env.env.ANDROID_SDK_ROOT);
  // The planner generates a native project whenever its Gradle wrapper is absent.
  // A folder containing only a screenshot starter must not prevent that prebuild.
  const java = await probeToolchain(env, "java", ["-version"]);
  return hasSdk && java.ok;
}

/** Extract the body of the first `signingConfigs { ... }` block, if present. */
function extractBracedBlock(source: string, startIndex: number): string | null {
  const open = source.indexOf("{", startIndex);
  if (open < 0) return null;
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === "{") depth++;
    else if (source[i] === "}") {
      depth--;
      if (depth === 0) return source.slice(open + 1, i);
    }
  }
  return null;
}

/**
 * A `signingConfigs` block always contains a `debug` config in the Expo/RN
 * template, and the stock template even points the release build type at it. A
 * real release signing config is any signing entry whose `storeFile` is not
 * `debug.keystore`; the entry's name (`release`, `ambleUpload`, ...) is project
 * defined and is not a reliable signal.
 */
function hasReleaseSigningConfig(source: string): boolean {
  const signingIndex = source.search(/\bsigningConfigs\b/);
  if (signingIndex < 0) return false;
  const signingBlock = extractBracedBlock(source, signingIndex);
  if (!signingBlock) return false;
  const storeFiles = [...signingBlock.matchAll(/\bstoreFile\b[^\n]*/g)].map((match) => match[0]);
  if (!storeFiles.some((line) => !/debug\.keystore/.test(line))) return false;
  // The release build type must not still fall back to the debug config.
  const buildTypesIndex = source.search(/\bbuildTypes\b/);
  if (buildTypesIndex >= 0) {
    const buildTypesBlock = extractBracedBlock(source, buildTypesIndex);
    if (buildTypesBlock) {
      const releaseTypeIndex = buildTypesBlock.search(/\brelease\b/);
      if (releaseTypeIndex >= 0) {
        const releaseType = extractBracedBlock(buildTypesBlock, releaseTypeIndex);
        if (releaseType && /signingConfig\s+signingConfigs\.debug\b/.test(releaseType)) {
          return false;
        }
      }
    }
  }
  return true;
}

/**
 * A release build needs the user's own signing config. Without a real release
 * keystore a Gradle release build is debug-signed and Play rejects it, so the
 * planner fails closed instead of producing an unuploadable bundle.
 */
function detectAndroidSigning(env: StoreReleaseEnvironment, cwd: string): boolean {
  if (!env.exists(env.join(cwd, "android"))) return false;
  const candidates = [
    env.join(cwd, "android", "app", "build.gradle"),
    env.join(cwd, "android", "app", "build.gradle.kts"),
    env.join(cwd, "android", "build.gradle"),
  ];
  return candidates.some((path) => {
    const raw = env.readTextFile(path);
    return Boolean(raw && hasReleaseSigningConfig(raw));
  });
}

export interface ReleasePlanFromEnvironment {
  plan: ReleasePlan;
  source: ReleaseSourceState;
  prerequisites: ReleasePrerequisite[];
  appIdentifier: string | null;
}

/** Gather host facts and produce the raw plan, including the runnable commands. */
export async function planReleaseFromEnvironment(
  env: StoreReleaseEnvironment,
  input: StoreReleaseInspectInput,
  options: { allowProjectCode?: boolean } = {},
): Promise<ReleasePlanFromEnvironment> {
  if (input.platform === "ios" && input.androidRelease) {
    throw new Error("androidRelease is only valid for Android");
  }
  const artifactPath =
    input.platform === "android"
      ? expectedAndroidArtifactPath(env, input.cwd)
      : expectedIosArtifactPath(env, input.cwd);
  const fastlane = resolveFastlane({
    env: env.env,
    exists: env.exists,
    join: env.join,
    hostPlatform: process.platform,
  });
  const androidProjectExists = hasNativeAndroidProject(env, input.cwd);
  const signingReady = detectAndroidSigning(env, input.cwd);
  const iosProjectExists = hasNativeIosProject(env, input.cwd);
  const credentialsPath = resolveCredentialsPath(env, input.cwd, input.platform);
  const declaredBump = input.platform === "android" ? readPublishVersionBump(env, input.cwd) : null;
  const declaredPrebuild = input.platform === "android" && readPublishPrebuild(env, input.cwd);
  const [
    source,
    appIdentifier,
    fastlaneProbe,
    ruby,
    homebrew,
    androidToolchainReady,
    iosToolchainReady,
  ] = await Promise.all([
    readGitState(env, input.cwd),
    resolveAppIdentifier(env, input.cwd, input.platform, options),
    probeFastlane(env, fastlane, input.cwd),
    probeToolchain(env, "ruby", ["--version"]),
    process.platform === "darwin"
      ? probeToolchain(env, "brew", ["--version"])
      : Promise.resolve(null),
    detectAndroidToolchain(env),
    detectIosToolchain(env),
  ]);

  const plan = planRelease({
    platform: input.platform,
    source: { choice: input.sourceChoice, requestedBranch: input.branch ?? null, ...source },
    build: {
      prebuildRequired:
        input.platform === "android"
          ? declaredPrebuild || !androidProjectExists
          : !iosProjectExists,
      androidToolchainReady,
      signingReady,
      bumpAndroidVersion: env.readTextFile(env.join(input.cwd, "app.json")) !== null,
      iosProjectExists,
      iosToolchainReady,
      bumpIosBuildNumber: env.readTextFile(env.join(input.cwd, "app.json")) !== null,
      versionBumpBlocker: input.platform === "android" ? versionBumpBlocker(env, input.cwd) : null,
      versionBumpCommand: declaredBump
        ? {
            command: declaredBump.command,
            args: declaredBump.args,
            env:
              declaredBump.credentials && credentialsPath
                ? { SUPPLY_JSON_KEY: credentialsPath }
                : {},
          }
        : null,
    },
    submission: {
      platform: input.platform,
      appIdentifier,
      artifactPath,
      artifactExists: artifactPath ? env.exists(artifactPath) : false,
      fastlaneInstalled: fastlaneProbe.ok,
      fastlaneCommand: fastlane.command,
      fastlaneEnv: fastlane.env,
      credentialsPath,
      hostPlatform: process.platform,
      ...(input.platform === "android" && input.androidRelease
        ? {
            track: input.androidRelease.track,
            releaseStatus: input.androidRelease.releaseStatus,
          }
        : {}),
    },
  });

  const prerequisites = buildReleasePrerequisites({
    platform: input.platform,
    sourceChoice: input.sourceChoice,
    branch: source.branch,
    remote: source.remote,
    appIdentifier,
    fastlaneInstalled: fastlaneProbe.ok,
    rubyInstalled: ruby.ok,
    homebrewInstalled: Boolean(homebrew?.ok),
    credentialsPath,
    hostPlatform: process.platform,
    androidProjectExists,
    androidToolchainReady,
    signingReady,
    iosProjectExists,
    iosToolchainReady,
  });
  return { plan, source, prerequisites, appIdentifier };
}

/**
 * Gather the host facts a release depends on and turn them into a plan. Every probe
 * is best-effort: a probe that fails reads as "not ready" and the planner explains
 * which requirement is missing, so the wizard never shows a dead end.
 */
export async function inspectRelease(
  env: StoreReleaseEnvironment,
  input: StoreReleaseInspectInput,
): Promise<StoreReleaseInspectResult> {
  if (input.platform === "ios" && input.androidRelease) {
    throw new Error("androidRelease is only valid for Android");
  }
  const { plan, source, prerequisites, appIdentifier } = await planReleaseFromEnvironment(
    env,
    input,
    { allowProjectCode: input.allowProjectCode === true },
  );
  const configurationExecutionRequired =
    !input.allowProjectCode && hasDynamicExpoConfig(env, input.cwd);
  if (configurationExecutionRequired) {
    const identity = prerequisites.find((item) => item.id === "app-identity");
    if (identity) {
      identity.status = "manual";
      identity.detail = "This project's app identity depends on executable configuration.";
      identity.fix =
        "Open Publish in an updated Amble client to read this project's configuration and check the release.";
    }
  }
  const wireSource = {
    branch: source.branch,
    dirty: source.dirty,
    unpushed: source.unpushed,
    githubConnected: source.githubConnected,
    branches: source.branches,
  };
  const release =
    input.platform === "android"
      ? readStaticAndroidReleaseInfo(
          env,
          input.cwd,
          input.androidRelease ?? { track: "internal", releaseStatus: "draft" },
          Boolean(
            env.readTextFile(env.join(input.cwd, "app.json")) ||
            readPublishVersionBump(env, input.cwd),
          ),
          appIdentifier,
          !configurationExecutionRequired &&
            !(input.sourceChoice === "branch" && input.branch && input.branch !== source.branch),
        )
      : undefined;

  if (plan.status === "manual") {
    return {
      platform: plan.platform,
      status: "manual",
      reason: configurationExecutionRequired
        ? "This project's app identity has not been checked because its configuration runs project code."
        : plan.reason,
      nextStep: configurationExecutionRequired
        ? "Open Publish in an updated Amble client to read this project's configuration and check the release."
        : plan.nextStep,
      confirmLabel: null,
      steps: [],
      source: wireSource,
      prerequisites,
      ...(configurationExecutionRequired ? { configurationExecutionRequired: true } : {}),
      ...(release ? { release } : {}),
    };
  }
  return {
    platform: plan.platform,
    status: "ready",
    reason: null,
    nextStep: null,
    confirmLabel: plan.confirmLabel,
    steps: plan.steps.map((step) => ({ id: step.id, title: step.title, detail: step.detail })),
    source: wireSource,
    prerequisites,
    ...(release ? { release } : {}),
  };
}
