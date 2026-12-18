// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import path from "node:path";

const PASEO_NODE_ENV = "PASEO_NODE_ENV";
const ELECTRON_RUN_AS_NODE = "ELECTRON_RUN_AS_NODE";
const WINDOWS_NO_DEFAULT_CWD_IN_EXE_PATH = "NoDefaultCurrentDirectoryInExePath";

// COMPAT(ambleEnvNames): every prefix is stripped until the PASEO_ fallback is removed.
const RUNTIME_CONTROL_ENV_KEYS = [
  "AMBLE_NODE_ENV",
  "LYRE_NODE_ENV",
  PASEO_NODE_ENV,
  "AMBLE_DESKTOP_MANAGED",
  "LYRE_DESKTOP_MANAGED",
  "PASEO_DESKTOP_MANAGED",
  "AMBLE_SUPERVISED",
  "LYRE_SUPERVISED",
  "PASEO_SUPERVISED",
  ELECTRON_RUN_AS_NODE,
  "ELECTRON_NO_ATTACH_CONSOLE",
  "ESBUILD_BINARY_PATH",
] as const;

/**
 * Daemon-owned secrets that no external process needs. The daemon loads these
 * itself; a project script, terminal or agent child that inherited them could
 * forward them to a model or remote build. Internal daemon children
 * (`createPaseoInternalEnv`) keep the full environment.
 */
const DAEMON_SECRET_ENV_KEYS = [
  "AMBLE_CALLS_GATEWAY_TOKEN",
  "LYRE_CALLS_GATEWAY_TOKEN",
  "PASEO_CALLS_GATEWAY_TOKEN",
  "AMBLE_PASSWORD",
  "LYRE_PASSWORD",
  "PASEO_PASSWORD",
  "AMBLE_HOST_ACCOUNT_PASSWORD",
  "LYRE_HOST_ACCOUNT_PASSWORD",
  // A cloud computer's control credential: it can read the computer's decrypted secrets from the
  // control service, so agents and terminals must not inherit it. Git uses its own capability.
  "AMBLE_CLOUD_RUNTIME_TOKEN",
  "LYRE_CLOUD_RUNTIME_TOKEN",
  "PASEO_CLOUD_RUNTIME_TOKEN",
] as const;

const APPIMAGE_RUNTIME_ENV_KEYS = [
  "APPIMAGE",
  "APPDIR",
  "ARGV0",
  "OWD",
  "APPIMAGE_LIBRARY_PATH",
] as const;

const APPIMAGE_PATH_LIST_VARS = [
  { key: "PATH", splitRegex: /:/ },
  { key: "LD_LIBRARY_PATH", splitRegex: /[:;]/ },
  { key: "XDG_DATA_DIRS", splitRegex: /:/ },
  { key: "GSETTINGS_SCHEMA_DIR", splitRegex: /:/ },
] as const;

export type PaseoNodeEnv = "development" | "production" | "test";
export type ProcessEnvRecord = Record<string, string | undefined>;
export type ExternalProcessEnv = NodeJS.ProcessEnv & Record<string, string>;

function stripTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value.charCodeAt(end - 1) === 47) end -= 1;
  return value.slice(0, end);
}

function normalizeAppDir(rawAppDir: string | undefined): string | null {
  if (!rawAppDir) return null;
  const normalized = stripTrailingSlashes(path.posix.normalize(rawAppDir));
  return normalized.startsWith("/") ? normalized : null;
}

function isAppDirPathSegment(segment: string, appDir: string): boolean {
  if (!segment.startsWith("/")) return false;
  const normalized = stripTrailingSlashes(path.posix.normalize(segment));
  return normalized === appDir || normalized.startsWith(`${appDir}/`);
}

function stripAppDirSegments(
  value: string,
  appDir: string,
  splitRegex: RegExp,
): string | undefined {
  const segments = value.split(splitRegex);
  const filtered = segments.filter((segment) => !isAppDirPathSegment(segment, appDir));
  if (filtered.length === segments.length) {
    return value.length === 0 ? undefined : value;
  }
  const joined = filtered.join(":");
  return joined.length === 0 ? undefined : joined;
}

/**
 * Remove Linux AppImage runtime variables and `$APPDIR` path-list entries from a
 * child environment object without touching Electron main's own `process.env`.
 */
export function stripAppImageRuntimeEnv(
  env: ProcessEnvRecord,
  options?: { platform?: NodeJS.Platform },
): void {
  const platform = options?.platform ?? process.platform;
  if (platform !== "linux") return;
  if (!env.APPIMAGE && !env.APPDIR) return;

  const appDir = normalizeAppDir(env.APPDIR);

  for (const key of APPIMAGE_RUNTIME_ENV_KEYS) {
    delete env[key];
  }

  if (!appDir) return;

  for (const { key, splitRegex } of APPIMAGE_PATH_LIST_VARS) {
    const value = env[key];
    if (typeof value !== "string") continue;
    const scrubbed = stripAppDirSegments(value, appDir, splitRegex);
    if (scrubbed === undefined) {
      delete env[key];
    } else {
      env[key] = scrubbed;
    }
  }
}

/** Keep Linux launcher metadata in the desktop process that owns it. */
export function stripLinuxDesktopRuntimeEnv(
  env: ProcessEnvRecord,
  options?: { platform?: NodeJS.Platform },
): void {
  const platform = options?.platform ?? process.platform;
  if (platform !== "linux") return;

  if (env.CHROME_DESKTOP === "Paseo.desktop" || env.CHROME_DESKTOP === "paseo-desktop.desktop") {
    delete env.CHROME_DESKTOP;
  }
  delete env.PASEO_DESKTOP_SANDBOX_REASON;
  stripAppImageRuntimeEnv(env, { platform });
}

/**
 * Set `NoDefaultCurrentDirectoryInExePath=1` on Windows unless the environment
 * already defines it (under any case).
 */
export function applyWindowsNoDefaultCurrentDirectoryInExePath(
  env: ProcessEnvRecord,
  options?: { platform?: NodeJS.Platform },
): void {
  if ((options?.platform ?? process.platform) !== "win32") return;
  const hasExplicitValue = Object.keys(env).some(
    (key) =>
      key.toLowerCase() === WINDOWS_NO_DEFAULT_CWD_IN_EXE_PATH.toLowerCase() &&
      env[key] !== undefined,
  );
  if (!hasExplicitValue) {
    env[WINDOWS_NO_DEFAULT_CWD_IN_EXE_PATH] = "1";
  }
}

function buildInternalProcessEnv<T extends ProcessEnvRecord>(baseEnv: T): T {
  return { ...baseEnv };
}

function buildExternalProcessEnv(
  baseEnv: ProcessEnvRecord,
  overlays: ProcessEnvRecord[],
): ExternalProcessEnv {
  const sanitized = { ...baseEnv };
  const canonical = (key: string) => (process.platform === "win32" ? key.toUpperCase() : key);
  for (const overlay of overlays) {
    for (const [key, value] of Object.entries(overlay)) {
      // Windows treats names case-insensitively. A tombstone or replacement must
      // remove every inherited alias before Node chooses the child environment.
      for (const existing of Object.keys(sanitized)) {
        if (canonical(existing) === canonical(key)) delete sanitized[existing];
      }
      if (value !== undefined) sanitized[key] = value;
    }
  }
  const blocked = new Set<string>([...RUNTIME_CONTROL_ENV_KEYS, ...DAEMON_SECRET_ENV_KEYS]);
  for (const key of Object.keys(sanitized)) {
    if (blocked.has(canonical(key))) delete sanitized[key];
  }
  stripLinuxDesktopRuntimeEnv(sanitized);
  for (const [key, value] of Object.entries(sanitized)) {
    if (value === undefined) {
      delete sanitized[key];
    }
  }
  return sanitized as ExternalProcessEnv;
}

export function createPaseoInternalEnv(baseEnv: ProcessEnvRecord): NodeJS.ProcessEnv {
  return buildInternalProcessEnv(baseEnv) as NodeJS.ProcessEnv;
}

export function createExternalProcessEnv(
  baseEnv: ProcessEnvRecord,
  ...overlays: ProcessEnvRecord[]
): ExternalProcessEnv {
  return buildExternalProcessEnv(baseEnv, overlays);
}

export function createExternalCommandProcessEnv(
  _command: string,
  baseEnv: ProcessEnvRecord,
  ...overlays: ProcessEnvRecord[]
): ExternalProcessEnv {
  // Deprecated command parameter: retained while callers migrate to createExternalProcessEnv.
  return buildExternalProcessEnv(baseEnv, overlays);
}

export function buildSelfNodeCommand(
  args: string[],
  envOverlay?: ProcessEnvRecord,
): {
  command: string;
  args: string[];
  env: ExternalProcessEnv;
} {
  const env = buildExternalProcessEnv(process.env, []);
  Object.assign(env, { [ELECTRON_RUN_AS_NODE]: "1" }, envOverlay);
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) {
      delete env[key];
    }
  }
  return {
    command: process.execPath,
    args,
    env,
  };
}

export function resolvePaseoNodeEnv(env: NodeJS.ProcessEnv): PaseoNodeEnv | undefined {
  const value = env[PASEO_NODE_ENV];
  return value === "development" || value === "production" || value === "test" ? value : undefined;
}
