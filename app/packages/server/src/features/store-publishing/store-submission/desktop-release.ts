import { STORE_SUBMISSION_CODES, StoreSubmissionError } from "./errors.js";
import { listDesktopPublishScripts } from "./publish-scripts.js";
import type { PublishScript } from "@getpaseo/protocol/store-submission";

export interface DesktopReleaseCommandResult {
  ok: boolean;
  stdout: string;
  stderr: string;
}

export interface DesktopReleaseEnvironment {
  readTextFile(path: string): string | null;
  exists(path: string): boolean;
  join(...parts: string[]): string;
  run(
    command: string,
    args: string[],
    cwd?: string,
    envOverlay?: Record<string, string | undefined>,
  ): Promise<DesktopReleaseCommandResult>;
  /** Optional probes so read-only tests and partial environments can omit them. */
  platform?: NodeJS.Platform;
  env?: Record<string, string | undefined>;
  readDir?: (path: string) => string[];
  fileSize?: (path: string) => number | null;
  fileMtime?: (path: string) => number | null;
}

const CONFIG_CANDIDATES = [
  "electron-builder.yml",
  "electron-builder.yaml",
  "electron-builder.json",
  "electron-builder.js",
  "electron-builder.ts",
  "electron-builder.cjs",
  "electron-builder.mjs",
] as const;

/** Config files Amble cannot read as text without executing the project. */
const OPAQUE_CONFIG = /\.(?:js|ts|cjs|mjs)$/;

export type DesktopBuildTarget = "mac" | "win" | "linux";
export type DesktopSigningMode = "sign" | "skip";
export type DesktopReleaseDestination = "upload" | "local";

export interface DesktopBuildTargetStatus {
  id: DesktopBuildTarget;
  supported: boolean;
  detail: string | null;
}

export interface DesktopSigningStatus {
  /** null when the host cannot tell without running a build. */
  configured: boolean | null;
  detail: string;
}

export interface DesktopPublishStatus {
  /**
   * Provider id from the project's electron-builder `publish` configuration (`github`, `s3`,
   * `generic`, ...). null means the configuration was read and declares no destination.
   */
  provider: string | null;
  /**
   * The configuration could not be read as text (a JS/TS config, or an unparsed provider), so
   * the host cannot prove there is no destination and must not refuse the upload.
   */
  opaque: boolean;
}

export interface DesktopReleaseInspection {
  status: "ready" | "manual";
  reason: string | null;
  nextStep: string | null;
  configPath: string | null;
  hostPlatform: "darwin" | "win32" | "linux";
  targets: DesktopBuildTargetStatus[];
  signing: DesktopSigningStatus;
  publish: DesktopPublishStatus;
  outputDir: string;
  scripts?: PublishScript[];
}

export interface DesktopReleaseRunOptions {
  targets?: DesktopBuildTarget[];
  signing?: DesktopSigningMode;
  destination?: DesktopReleaseDestination;
}

export interface DesktopReleaseArtifact {
  path: string;
  bytes: number;
}

export interface DesktopReleaseRunResult extends DesktopReleaseCommandResult {
  artifacts: DesktopReleaseArtifact[];
  outputDir: string;
}

const DEFAULT_OUTPUT_DIR = "dist";
const TARGET_LABELS: Record<DesktopBuildTarget, string> = {
  win: "Windows",
  mac: "macOS",
  linux: "Linux",
};
const TARGET_ORDER: DesktopBuildTarget[] = ["win", "mac", "linux"];

/** Signing variables removed from a skip-signing build; undefined deletes them. */
const SIGNING_ENV_KEYS = [
  "CSC_LINK",
  "CSC_NAME",
  "CSC_KEY_PASSWORD",
  "WIN_CSC_LINK",
  "WIN_CSC_KEY_PASSWORD",
  "APPLE_ID",
  "APPLE_APP_SPECIFIC_PASSWORD",
  "APPLE_TEAM_ID",
  "APPLE_API_KEY",
  "APPLE_API_KEY_ID",
  "APPLE_API_ISSUER",
] as const;

const ARTIFACT_EXTENSIONS =
  /\.(?:exe|msi|msix|appx|dmg|pkg|zip|AppImage|deb|rpm|snap|tar\.gz|7z)$/i;

function hostPlatformOf(env: DesktopReleaseEnvironment): "darwin" | "win32" | "linux" {
  const platform = env.platform ?? process.platform;
  if (platform === "darwin" || platform === "win32") return platform;
  return "linux";
}

function targetStatuses(host: "darwin" | "win32" | "linux"): DesktopBuildTargetStatus[] {
  return TARGET_ORDER.map((id) => {
    if (id !== "mac" || host === "darwin") return { id, supported: true, detail: null };
    return {
      id,
      supported: false,
      detail: `${TARGET_LABELS[id]} builds require a Mac. Build it on a Mac host.`,
    };
  });
}

/**
 * Targets the host cannot build. The inspection reports these so the client can disable them,
 * but a client is untrusted: the host refuses them before any command runs rather than starting a
 * build that cannot succeed.
 */
function unsupportedTargets(
  host: "darwin" | "win32" | "linux",
  targets: readonly DesktopBuildTarget[] | undefined,
): DesktopBuildTargetStatus[] {
  if (!targets || targets.length === 0) return [];
  const statuses = new Map(targetStatuses(host).map((status) => [status.id, status]));
  return targets
    .map((id) => statuses.get(id))
    .filter(
      (status): status is DesktopBuildTargetStatus => status !== undefined && !status.supported,
    );
}

function configText(
  env: DesktopReleaseEnvironment,
  cwd: string,
  configPath: string | null,
): string | null {
  if (!configPath || configPath === "package.json#build") return null;
  if (OPAQUE_CONFIG.test(configPath)) return null;
  return env.readTextFile(env.join(cwd, configPath));
}

function packageBuild(env: DesktopReleaseEnvironment, cwd: string): Record<string, unknown> | null {
  const raw = env.readTextFile(env.join(cwd, "package.json"));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { build?: unknown };
    if (typeof parsed.build === "object" && parsed.build !== null) {
      return parsed.build as Record<string, unknown>;
    }
  } catch {
    // Treated as no configuration.
  }
  return null;
}

function outputDirOf(
  env: DesktopReleaseEnvironment,
  cwd: string,
  configPath: string | null,
): string {
  const sanitize = (value: unknown): string | null => {
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > 200) return null;
    if (
      trimmed.startsWith("/") ||
      /^[a-zA-Z]:/.test(trimmed) ||
      trimmed.split(/[\\/]/).includes("..")
    ) {
      return null;
    }
    return trimmed;
  };
  const fromDirectories = (directories: unknown): string | null => {
    if (typeof directories !== "object" || directories === null) return null;
    return sanitize((directories as Record<string, unknown>).output);
  };
  if (configPath === "package.json#build") {
    return fromDirectories(packageBuild(env, cwd)?.directories) ?? DEFAULT_OUTPUT_DIR;
  }
  if (configPath?.endsWith(".json")) {
    const raw = env.readTextFile(env.join(cwd, configPath));
    if (raw) {
      try {
        return (
          fromDirectories((JSON.parse(raw) as Record<string, unknown>).directories) ??
          DEFAULT_OUTPUT_DIR
        );
      } catch {
        return DEFAULT_OUTPUT_DIR;
      }
    }
    return DEFAULT_OUTPUT_DIR;
  }
  const text = configText(env, cwd, configPath);
  if (text) {
    const match = /directories:\s*\n(?:\s+output:\s*["']?([^"'\n#]+))/.exec(text);
    const value = sanitize(match?.[1]);
    if (value) return value;
  }
  return DEFAULT_OUTPUT_DIR;
}

function hasAppleCredentials(vars: Record<string, string | undefined>): boolean {
  if (vars.CSC_LINK || vars.CSC_NAME) return true;
  if (vars.APPLE_ID && vars.APPLE_APP_SPECIFIC_PASSWORD && vars.APPLE_TEAM_ID) return true;
  return Boolean(vars.APPLE_API_KEY && vars.APPLE_API_KEY_ID && vars.APPLE_API_ISSUER);
}

function hasWindowsCredentials(vars: Record<string, string | undefined>): boolean {
  return Boolean(vars.WIN_CSC_LINK || vars.CSC_LINK);
}

function configMentionsSigning(source: string): boolean {
  if (/identity\s*:\s*(?!null)/.test(source)) return true;
  if (/certificate(?:File|SubjectName|Sha1)\s*:/.test(source)) return true;
  return /notarize\s*:\s*true/.test(source);
}

function signingScope(apple: boolean, windows: boolean): string {
  if (apple && windows) return "macOS and Windows";
  return apple ? "macOS" : "Windows";
}

function signingStatus(
  env: DesktopReleaseEnvironment,
  cwd: string,
  configPath: string | null,
): DesktopSigningStatus {
  const vars = env.env ?? {};
  const appleCredentials = hasAppleCredentials(vars);
  const windowsCredentials = hasWindowsCredentials(vars);
  const text = configText(env, cwd, configPath);
  const pkg = configPath === "package.json#build" ? packageBuild(env, cwd) : null;
  const configSigned = Boolean(
    (text && configMentionsSigning(text)) || (pkg && configMentionsSigning(JSON.stringify(pkg))),
  );

  if (appleCredentials || windowsCredentials) {
    const scope = signingScope(appleCredentials, windowsCredentials);
    return {
      configured: true,
      detail: `Signing credentials for ${scope} are present on this computer.`,
    };
  }
  if (configSigned) {
    return {
      configured: true,
      detail: "The project configuration names signing or notarization credentials.",
    };
  }
  if (configPath !== null && text === null && pkg === null) {
    return {
      configured: null,
      detail:
        "The host cannot read this configuration without running it. Signing uses whatever the project and this computer already provide.",
    };
  }
  return {
    configured: false,
    detail:
      "No signing credentials were detected on this computer. Signed builds need the project's own credentials; skip signing to build installers for testing.",
  };
}

const MAX_PROVIDER_LENGTH = 60;
const RESERVED_PUBLISH_VALUES = new Set(["null", "false", "true", "never", "always", "undefined"]);

function boundedProvider(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_PROVIDER_LENGTH) return null;
  return trimmed;
}

/** electron-builder accepts a string shorthand, an object, or a list of either. */
function normalizeProvider(value: unknown): string | null {
  if (typeof value === "string") return boundedProvider(value);
  if (Array.isArray(value)) {
    for (const entry of value) {
      const provider = normalizeProvider(entry);
      if (provider) return provider;
    }
    return null;
  }
  if (typeof value === "object" && value !== null) {
    const provider = (value as Record<string, unknown>).provider;
    return typeof provider === "string" ? boundedProvider(provider) : null;
  }
  return null;
}

const PUBLISH_KEY = /(^|\n)[ \t]*publish[ \t]*:/;
const PROVIDER_TOKEN = "([A-Za-z0-9_.@/-]+)";
const YAML_PROVIDER_PATTERNS = [
  new RegExp(
    `(^|\\n)[ \\t]*publish[ \\t]*:[ \\t]*\\n[ \\t]*-[ \\t]*provider[ \\t]*:[ \\t]*["']?${PROVIDER_TOKEN}`,
  ),
  new RegExp(
    `(^|\\n)[ \\t]*publish[ \\t]*:[ \\t]*\\n[ \\t]+provider[ \\t]*:[ \\t]*["']?${PROVIDER_TOKEN}`,
  ),
  new RegExp(
    `(^|\\n)[ \\t]*publish[ \\t]*:[ \\t]*\\{[^}\\n]*provider[ \\t]*:[ \\t]*["']?${PROVIDER_TOKEN}`,
  ),
  new RegExp(`(^|\\n)[ \\t]*publish[ \\t]*:[ \\t]*["']?${PROVIDER_TOKEN}`),
];

/**
 * Read the publish destination from a config the host can parse as text. A `publish` key the
 * host cannot resolve to a provider is `opaque`, never "absent": a false "no destination"
 * refusal would block a project that does publish.
 */
function publishStatusOf(
  env: DesktopReleaseEnvironment,
  cwd: string,
  configPath: string | null,
): DesktopPublishStatus {
  const fromValue = (value: unknown): DesktopPublishStatus => {
    const provider = normalizeProvider(value);
    return provider ? { provider, opaque: false } : { provider: null, opaque: true };
  };
  if (configPath === null) return { provider: null, opaque: false };
  if (configPath === "package.json#build") {
    const build = packageBuild(env, cwd);
    if (!build || !("publish" in build)) return { provider: null, opaque: false };
    return fromValue(build.publish);
  }
  if (OPAQUE_CONFIG.test(configPath)) return { provider: null, opaque: true };
  const raw = configText(env, cwd, configPath);
  if (raw === null) return { provider: null, opaque: true };
  if (configPath.endsWith(".json")) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (!("publish" in parsed)) return { provider: null, opaque: false };
      return fromValue(parsed.publish);
    } catch {
      return { provider: null, opaque: true };
    }
  }
  if (!PUBLISH_KEY.test(raw)) return { provider: null, opaque: false };
  for (const pattern of YAML_PROVIDER_PATTERNS) {
    const match = pattern.exec(raw);
    const provider = match?.[match.length - 1];
    if (provider && !RESERVED_PUBLISH_VALUES.has(provider.toLowerCase())) {
      return { provider, opaque: false };
    }
  }
  return { provider: null, opaque: true };
}

/**
 * Desktop publishing runs the project's own electron-builder configuration. Amble does
 * not carry a config for the project, and never treats Amble's own release settings as
 * a project's (ADR-0022).
 */
export function inspectDesktopRelease(
  env: DesktopReleaseEnvironment,
  cwd: string,
): DesktopReleaseInspection {
  const hostPlatform = hostPlatformOf(env);
  const common = {
    hostPlatform,
    targets: targetStatuses(hostPlatform),
    signing: signingStatus(env, cwd, null),
    publish: publishStatusOf(env, cwd, null),
    outputDir: DEFAULT_OUTPUT_DIR,
  };
  const scripts = listDesktopPublishScripts(env, cwd);
  const builtInConfig =
    CONFIG_CANDIDATES.some((name) => env.exists(env.join(cwd, name))) || packageBuild(env, cwd);
  // Suggested commands nobody has added never block Amble's built-in electron-builder path.
  if (scripts && (scripts.length > 0 || !builtInConfig)) {
    const added = scripts.length > 0;
    return {
      ...common,
      // Older clients keep the Custom tab. Never advertise the direct builder as ready.
      status: "manual",
      reason: added
        ? "This project uses its own desktop build and release commands."
        : "This project suggests its own desktop commands. None has been added on this computer.",
      nextStep: added
        ? "Choose a command in Publish → Custom, or update Amble to use it here."
        : "Add them in Publish → Custom, then check again. Update Amble on this device if Custom has no Add button.",
      configPath: "amble.publish.json#desktop",
      ...(added ? { scripts } : {}),
    };
  }
  for (const name of CONFIG_CANDIDATES) {
    if (env.exists(env.join(cwd, name))) {
      return {
        status: "ready",
        reason: null,
        nextStep: null,
        configPath: name,
        ...common,
        signing: signingStatus(env, cwd, name),
        publish: publishStatusOf(env, cwd, name),
        outputDir: outputDirOf(env, cwd, name),
      };
    }
  }
  if (packageBuild(env, cwd)) {
    return {
      status: "ready",
      reason: null,
      nextStep: null,
      configPath: "package.json#build",
      ...common,
      signing: signingStatus(env, cwd, "package.json#build"),
      publish: publishStatusOf(env, cwd, "package.json#build"),
      outputDir: outputDirOf(env, cwd, "package.json#build"),
    };
  }
  return {
    status: "manual",
    reason: "This project has no electron-builder configuration.",
    nextStep:
      "Add electron-builder.yml (or a build key in package.json), or add your own desktop commands in Publish → Custom. Then check again.",
    configPath: null,
    ...common,
  };
}

function buildArguments(options: DesktopReleaseRunOptions): {
  args: string[];
  envOverlay: Record<string, string | undefined>;
} {
  const args = ["--no-install", "electron-builder"];
  const targets = options.targets ?? [];
  for (const target of TARGET_ORDER) {
    if (targets.includes(target)) args.push(`--${target}`);
  }
  args.push("--publish", options.destination === "local" ? "never" : "always");
  const envOverlay: Record<string, string | undefined> = {};
  if (options.signing === "skip") {
    for (const key of SIGNING_ENV_KEYS) envOverlay[key] = undefined;
    envOverlay.CSC_IDENTITY_AUTO_DISCOVERY = "false";
    args.push("-c.forceCodeSigning=false");
    if (targets.includes("mac")) {
      args.push("-c.mac.identity=null", "-c.mac.notarize=false");
    }
  }
  return { args, envOverlay };
}

/** List installers the run produced, ignoring anything older than the run start. */
function listArtifacts(
  env: DesktopReleaseEnvironment,
  cwd: string,
  outputDir: string,
  startedAt: number,
): DesktopReleaseArtifact[] {
  if (!env.readDir || !env.fileSize || !env.fileMtime) return [];
  let names: string[];
  try {
    names = env.readDir(env.join(cwd, outputDir));
  } catch {
    return [];
  }
  const artifacts: DesktopReleaseArtifact[] = [];
  for (const name of names.sort()) {
    if (!ARTIFACT_EXTENSIONS.test(name)) continue;
    const path = env.join(cwd, outputDir, name);
    const bytes = env.fileSize(path);
    const mtime = env.fileMtime(path);
    if (bytes === null || mtime === null || mtime < startedAt - 5000) continue;
    artifacts.push({ path: env.join(outputDir, name), bytes });
    if (artifacts.length >= 20) break;
  }
  return artifacts;
}

/** Package the desktop app with its own config; options narrow targets and signing. */
export async function runDesktopRelease(
  env: DesktopReleaseEnvironment,
  cwd: string,
  options: DesktopReleaseRunOptions = {},
): Promise<DesktopReleaseRunResult> {
  const inspection = inspectDesktopRelease(env, cwd);
  if (inspection.status !== "ready") {
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.notReady,
      inspection.reason ?? "Desktop publishing is not ready.",
      inspection.nextStep ?? undefined,
    );
  }
  const blocked = unsupportedTargets(inspection.hostPlatform, options.targets);
  if (blocked.length > 0) {
    const detail = blocked
      .map((status) => status.detail)
      .filter((value): value is string => Boolean(value))
      .join(" ");
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.notReady,
      detail || "This computer cannot build the selected target.",
      "Choose a target this computer supports, or build it on the required host.",
    );
  }
  // Refuse an upload the project cannot serve before running the build. An opaque config is
  // never refused: the host cannot prove the destination is missing.
  if (
    options.destination !== "local" &&
    !inspection.publish.opaque &&
    inspection.publish.provider === null
  ) {
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.notReady,
      "This project does not declare an electron-builder publish destination.",
      "Add a publish provider to electron-builder.yml (or the build key in package.json), or choose Installers only.",
    );
  }
  const { args, envOverlay } = buildArguments(options);
  const startedAt = Date.now();
  const result = await env.run(
    "npx",
    args,
    cwd,
    Object.keys(envOverlay).length > 0 ? envOverlay : undefined,
  );
  return {
    ...result,
    outputDir: inspection.outputDir,
    artifacts: result.ok ? listArtifacts(env, cwd, inspection.outputDir, startedAt) : [],
  };
}
