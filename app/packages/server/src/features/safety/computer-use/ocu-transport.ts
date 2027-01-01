import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import * as fs from "node:fs";
import { createRequire } from "node:module";
import * as nodePath from "node:path";
import { filterMcpStdioEnv } from "../mcp-network-admission/index.js";
import { ComputerUseError } from "./errors.js";

/** How to start the helper process. */
export interface OcuLaunch {
  command: string;
  args: string[];
}

/**
 * One live helper session. Element indices are only valid inside the session
 * that produced them, so callers must reuse a session across a read-then-act
 * sequence instead of spawning per call.
 */
export interface OcuTransport {
  listToolNames(): Promise<string[]>;
  callTool(name: string, args: Record<string, unknown>): Promise<unknown>;
  close(): Promise<void>;
}

export type OcuTransportFactory = () => Promise<OcuTransport>;

const requireFromHere = createRequire(import.meta.url);

/** Explicit helper binary; used by tests and unusual installs, never a download. */
export const OCU_PATH_ENV = "LYRE_COMPUTER_USE_PATH";
/** Explicit helper package root, overriding bundled detection. */
export const OCU_ROOT_ENV = "LYRE_COMPUTER_USE_ROOT";

const HELPER_BINARIES = ["open-computer-use", "ocu"] as const;
const PACKAGE_NAME = "open-computer-use";

/**
 * The helper's native executable inside its package. The macOS runtime lives in
 * the vendor's `.app` bundle because TCC permission prompts are attributed to
 * that bundle; the launcher the package ships spawns exactly this file with
 * `mcp`, so Amble does the same and needs no Node shim.
 */
export function ocuBinaryPath(platform: NodeJS.Platform, arch: string): string | null {
  if (platform === "darwin") {
    return nodePath.join("dist", "Open Computer Use.app", "Contents", "MacOS", "OpenComputerUse");
  }
  if (platform === "win32" || platform === "linux") {
    let directory: string | null = null;
    if (arch === "arm64") directory = "arm64";
    else if (arch === "x64") directory = "amd64";
    if (!directory) return null;
    return platform === "win32"
      ? nodePath.join("dist", "windows", directory, "open-computer-use.exe")
      : nodePath.join("dist", "linux", directory, "open-computer-use");
  }
  return null;
}

/**
 * Where the build stages the pinned helper for this platform. The packaged app
 * carries it as an `extraResource` at `resources/computer-use`, so no npm
 * dependency or runtime download is involved at install time.
 */
export function stagedOcuBinaryPath(platform: NodeJS.Platform): string | null {
  if (platform === "darwin") {
    return nodePath.join("Open Computer Use.app", "Contents", "MacOS", "OpenComputerUse");
  }
  if (platform === "win32") return "open-computer-use.exe";
  if (platform === "linux") return "open-computer-use";
  return null;
}

/**
 * electron-builder stores unpacked native files under `app.asar.unpacked`, but
 * `require.resolve` reports the logical `app.asar` path. Point back at the
 * unpacked copy, which is the only one that can be spawned.
 */
export function mapAsarUnpackedPath(candidate: string): string {
  return candidate.replace(/([\\/])app\.asar([\\/])/, "$1app.asar.unpacked$2");
}

interface ResolveLaunchOptions {
  platform?: NodeJS.Platform;
  arch?: string;
  env?: NodeJS.ProcessEnv;
  /** Filesystem existence probe, injected so detection is testable. */
  isFile?: (candidate: string) => boolean;
  /** Electron's resources directory; absent outside a packaged app. */
  resourcesPath?: string | null;
  /** Resolved `open-computer-use` package root; absent when the package is missing. */
  moduleRoot?: string | null;
}

/**
 * Resolve how to start the helper. A pinned copy ships inside the Amble
 * installation; Amble never downloads the helper at runtime.
 *
 * Order: explicit binary, then the bundled package (packaged app, then a source
 * checkout), then PATH for a global install an owner added themselves.
 */
export function resolveOcuLaunch(options: ResolveLaunchOptions = {}): OcuLaunch | null {
  const platform = options.platform ?? process.platform;
  const arch = options.arch ?? process.arch;
  const env = options.env ?? process.env;
  const isFile = options.isFile ?? defaultIsFile;

  const explicit = env[OCU_PATH_ENV]?.trim();
  if (explicit) return launchFor(explicit, platform);

  const resources = resolveResourcesPath(options);
  const staged = stagedOcuBinaryPath(platform);
  if (resources && staged) {
    const candidate = nodePath.join(resources, "computer-use", staged);
    if (isFile(candidate)) return launchFor(candidate, platform);
  }

  const relative = ocuBinaryPath(platform, arch);
  if (relative) {
    for (const root of bundledRoots({ ...options, env })) {
      const candidate = nodePath.join(root, relative);
      if (isFile(candidate)) return launchFor(candidate, platform);
    }
  }

  for (const name of HELPER_BINARIES) {
    const resolved = findOnPath(name, platform, env, isFile);
    if (resolved) return launchFor(resolved, platform);
  }
  return null;
}

/**
 * A batch shim (`.cmd`/`.bat`) is not directly spawnable without a shell, so a
 * PATH install on Windows launches through the command interpreter. The bundled
 * executable is a real binary and never takes this branch.
 */
export function launchFor(executable: string, platform: NodeJS.Platform): OcuLaunch {
  if (platform === "win32" && /\.(?:cmd|bat)$/i.test(executable)) {
    return { command: process.env.ComSpec ?? "cmd.exe", args: ["/c", executable, "mcp"] };
  }
  return { command: executable, args: ["mcp"] };
}

function resolveResourcesPath(options: ResolveLaunchOptions): string | null {
  return options.resourcesPath === undefined
    ? ((process as { resourcesPath?: string }).resourcesPath ?? null)
    : options.resourcesPath;
}

function bundledRoots(options: ResolveLaunchOptions & { env: NodeJS.ProcessEnv }): string[] {
  const roots: string[] = [];
  const configured = options.env[OCU_ROOT_ENV]?.trim();
  if (configured) roots.push(configured);

  const resources = resolveResourcesPath(options);
  if (resources) {
    roots.push(nodePath.join(resources, "app.asar.unpacked", "node_modules", PACKAGE_NAME));
    roots.push(nodePath.join(resources, PACKAGE_NAME));
  }

  const moduleRoot = options.moduleRoot === undefined ? resolveModuleRoot() : options.moduleRoot;
  if (moduleRoot) roots.push(moduleRoot);

  return [...new Set(roots)];
}

function resolveModuleRoot(): string | null {
  try {
    return mapAsarUnpackedPath(
      nodePath.dirname(requireFromHere.resolve(`${PACKAGE_NAME}/package.json`)),
    );
  } catch {
    return null;
  }
}

function defaultIsFile(candidate: string): boolean {
  try {
    return fs.statSync(candidate).isFile();
  } catch {
    return false;
  }
}

function findOnPath(
  name: string,
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv,
  isFile: (candidate: string) => boolean,
): string | null {
  const separator = nodePath.delimiter;
  const directories = (env.PATH ?? env.Path ?? "").split(separator).filter(Boolean);
  const extensions =
    platform === "win32" ? (env.PATHEXT ?? ".EXE;.CMD;.BAT;.COM").split(";").filter(Boolean) : [""];
  for (const directory of directories) {
    for (const extension of extensions) {
      const candidate = nodePath.join(directory, `${name}${extension}`);
      if (isFile(candidate)) return candidate;
    }
  }
  return null;
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new ComputerUseError("COMPUTER_USE_TIMEOUT", message)), ms);
    if (typeof timer.unref === "function") timer.unref();
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

/**
 * The Windows helper refuses its UI Automation text fallback unless this is set, because
 * the fallback can bring the target window to the foreground. Typing fails on most Windows
 * hosts without it. The host owner has already switched Computer use on and allowlisted
 * the app, so Amble enables it by default; an explicit value in the environment wins.
 */
export const OCU_WINDOWS_TEXT_FALLBACK_ENV = "OPEN_COMPUTER_USE_WINDOWS_ALLOW_UIA_TEXT_FALLBACK";

/** Environment for the helper process: the filtered ambient environment plus Windows typing. */
export function helperEnvironment(
  ambient: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
): Record<string, string> {
  const env = filterMcpStdioEnv(ambient, {});
  if (platform === "win32" && env[OCU_WINDOWS_TEXT_FALLBACK_ENV] === undefined) {
    env[OCU_WINDOWS_TEXT_FALLBACK_ENV] = "1";
  }
  return env;
}

export const OCU_CONNECT_TIMEOUT_MS = 15_000;
export const OCU_CALL_TIMEOUT_MS = 60_000;

/**
 * Build the real transport. The helper inherits PATH and other non-secret
 * ambient variables but, like every other stdio MCP subprocess Amble starts, not
 * ambient credential-looking variables.
 */
export function createStdioOcuTransport(launch: OcuLaunch): OcuTransport {
  let client: Client | undefined;
  let closing = false;

  const ensureConnected = async (): Promise<Client> => {
    if (client) return client;
    // The MCP SDK loads with the first connection, not with the daemon.
    const { Client: McpSdkClient } = await import("@modelcontextprotocol/sdk/client/index.js");
    const { StdioClientTransport } = await import("@modelcontextprotocol/sdk/client/stdio.js");
    const transport = new StdioClientTransport({
      command: launch.command,
      args: launch.args,
      env: helperEnvironment(process.env, process.platform),
      stderr: "pipe",
    });
    const created = new McpSdkClient(
      { name: "amble-computer-use", version: "1.0.0" },
      { capabilities: {} },
    );
    try {
      await withTimeout(
        created.connect(transport),
        OCU_CONNECT_TIMEOUT_MS,
        "The computer-use helper did not start in time.",
      );
    } catch (error) {
      await created.close().catch(() => undefined);
      throw new ComputerUseError(
        "COMPUTER_USE_HELPER_UNAVAILABLE",
        `The computer-use helper could not be started: ${describeFailure(error)}`,
      );
    }
    client = created;
    return created;
  };

  return {
    async listToolNames() {
      const connected = await ensureConnected();
      const listed = await withTimeout(
        connected.listTools(),
        OCU_CALL_TIMEOUT_MS,
        "The computer-use helper did not answer in time.",
      );
      return listed.tools.map((tool) => tool.name);
    },
    async callTool(name, args) {
      const connected = await ensureConnected();
      try {
        return await withTimeout(
          connected.callTool({ name, arguments: args }),
          OCU_CALL_TIMEOUT_MS,
          `The computer-use helper did not finish "${name}" in time.`,
        );
      } catch (error) {
        if (error instanceof ComputerUseError) throw error;
        throw new ComputerUseError(
          "COMPUTER_USE_CALL_FAILED",
          `The computer-use helper failed "${name}": ${describeFailure(error)}`,
        );
      }
    },
    async close() {
      if (closing) return;
      closing = true;
      const current = client;
      client = undefined;
      await current?.close().catch(() => undefined);
    },
  };
}

function describeFailure(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message.trim();
  return "unknown error";
}
