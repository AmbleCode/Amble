import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import path from "node:path";

import type {
  ContainerCommandResult,
  ContainerCommandRunner,
} from "../../cloud/temporary-containers/index.js";
import type { SandboxToolsConfig } from "./config.js";
import { sandboxScopeKey, type SandboxSessionInfo } from "./decision.js";

export const SANDBOX_LABEL = "amble.sandbox";
export const SANDBOX_KEY_LABEL = "amble.sandbox.key";
export const SANDBOX_HASH_LABEL = "amble.sandbox.hash";

const CREATE_TIMEOUT_MS = 5 * 60_000;
const SETUP_TIMEOUT_MS = 10 * 60_000;
const CONTROL_TIMEOUT_MS = 60_000;
const KEEP_ALIVE = "while :; do sleep 3600; done";

async function ensureDirectory(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true });
}

export class SandboxUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SandboxUnavailableError";
  }
}

export interface SandboxEngine {
  command: "docker" | "podman";
  version: string;
}

export interface SandboxMount {
  host: string;
  container: string;
  readOnly: boolean;
}

export interface SandboxContainerSpec {
  name: string;
  key: string;
  /** Changes whenever anything that shapes the container changes. */
  hash: string;
  image: string;
  workdir: string;
  /** Container folders tools may touch. File tools stay inside these. */
  roots: readonly string[];
  /** The agent workspace is mounted read-only: write and edit tools are refused. */
  readOnlyWorkspace: boolean;
  mounts: readonly SandboxMount[];
  /** Created before the container starts. */
  hostDirsToCreate: readonly string[];
  runArgs: readonly string[];
  setupCommand?: string;
}

export interface SandboxContainer {
  engine: SandboxEngine;
  spec: SandboxContainerSpec;
}

function shortHash(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 12);
}

function slug(value: string): string {
  const cleaned = value.replace(/[^A-Za-z0-9_.-]+/g, "-").replace(/^[^A-Za-z0-9]+/, "");
  return cleaned.slice(0, 24) || "box";
}

/**
 * The folders a sandbox can see, as container paths, each marked read-only when it is. Pure: the
 * approval card reads it to say what a command could reach, with no container started.
 */
export function sandboxMountTargets(
  config: Pick<SandboxToolsConfig, "workspaceAccess" | "extraFolders">,
): string[] {
  const targets: string[] = [];
  if (config.workspaceAccess === "rw") targets.push("/workspace (this workspace)");
  else {
    targets.push("/workspace (private to the sandbox)");
    if (config.workspaceAccess === "ro") targets.push("/agent (this workspace, read-only)");
  }
  for (const folder of config.extraFolders) {
    const target = (folder.containerPath ?? defaultFolderTarget(folder.hostPath)).replace(
      /\/+$/,
      "",
    );
    targets.push(folder.readOnly ? `${target} (read-only)` : target);
  }
  return targets;
}

function defaultFolderTarget(hostPath: string): string {
  const base =
    hostPath
      .replace(/[\\/]+$/, "")
      .split(/[\\/]/)
      .pop() ?? "folder";
  return `/mnt/${slug(base)}`;
}

/** Pure: the container this session needs, from config plus session. No engine calls. */
export function buildSandboxContainerSpec(input: {
  config: SandboxToolsConfig;
  session: SandboxSessionInfo;
  home: string;
  hostUser?: string;
}): SandboxContainerSpec {
  const { config, session, home } = input;
  const baseKey = sandboxScopeKey(config, session);
  const key =
    config.scope === "shared" && config.workspaceAccess !== "none"
      ? `shared-${shortHash(session.workspaceDir)}`
      : baseKey;
  const name = `amble-sandbox-${slug(key)}-${shortHash(key).slice(0, 8)}`;
  const privateDir = path.join(home, "sandboxes", slug(key) + "-" + shortHash(key).slice(0, 8));

  const mounts: SandboxMount[] = [];
  const hostDirsToCreate: string[] = [];
  let workdir = "/workspace";
  const roots = ["/workspace"];
  if (config.workspaceAccess === "rw") {
    mounts.push({ host: session.workspaceDir, container: "/workspace", readOnly: false });
  } else {
    mounts.push({ host: privateDir, container: "/workspace", readOnly: false });
    hostDirsToCreate.push(privateDir);
    if (config.workspaceAccess === "ro") {
      mounts.push({ host: session.workspaceDir, container: "/agent", readOnly: true });
      roots.unshift("/agent");
      workdir = "/agent";
    }
  }
  for (const folder of config.extraFolders) {
    const container = (folder.containerPath ?? defaultFolderTarget(folder.hostPath)).replace(
      /\/+$/,
      "",
    );
    mounts.push({ host: folder.hostPath, container, readOnly: folder.readOnly });
    roots.push(container);
  }

  const user = config.user ?? input.hostUser;
  const args: string[] = [
    "run",
    "-d",
    "--name",
    name,
    "--label",
    `${SANDBOX_LABEL}=true`,
    "--label",
    `${SANDBOX_KEY_LABEL}=${key}`,
    "--cap-drop",
    "ALL",
    "--security-opt",
    "no-new-privileges",
    "--pids-limit",
    String(config.pidsLimit),
    "--network",
    config.network,
    "-w",
    workdir,
  ];
  if (config.memory !== undefined) args.push("--memory", String(config.memory));
  if (config.cpus !== undefined) args.push("--cpus", String(config.cpus));
  if (user) args.push("--user", user);
  if (config.readOnlyRoot) {
    args.push("--read-only", "--tmpfs", "/tmp", "--tmpfs", "/var/tmp", "--tmpfs", "/run");
  }
  for (const mount of mounts) {
    args.push("-v", `${mount.host}:${mount.container}${mount.readOnly ? ":ro" : ""}`);
  }
  for (const [envName, value] of Object.entries(config.env)) {
    args.push("-e", `${envName}=${value}`);
  }
  // The hash covers everything above so a changed setting recreates the container.
  const hash = shortHash(JSON.stringify([args.slice(3), config.image, config.setupCommand ?? ""]));
  // Insert the hash label after the first label pair.
  args.splice(6, 0, "--label", `${SANDBOX_HASH_LABEL}=${hash}`);
  args.push(config.image, "sh", "-c", KEEP_ALIVE);

  return {
    name,
    key,
    hash,
    image: config.image,
    workdir,
    roots,
    readOnlyWorkspace: config.workspaceAccess === "ro",
    mounts,
    hostDirsToCreate,
    runArgs: args,
    ...(config.setupCommand?.trim() ? { setupCommand: config.setupCommand } : {}),
  };
}

export interface SandboxManagerOptions {
  home: string;
  runner: ContainerCommandRunner;
  detectEngine: () => Promise<SandboxEngine | null>;
  now?: () => number;
  makeDir?: (dir: string) => Promise<void>;
  /** uid:gid on POSIX hosts, so files in a mounted folder keep their owner. */
  hostUser?: string;
}

export interface SandboxExecOptions {
  /** Used with `sh -c <script> sandbox <args...>`. */
  args?: readonly string[];
  input?: string;
  timeoutMs: number;
  login?: boolean;
  maxBuffer?: number;
}

export interface SandboxListEntry {
  name: string;
  key: string;
  state: string;
  image: string;
}

export class SandboxManager {
  private readonly queues = new Map<string, Promise<unknown>>();
  private readonly lastUsed = new Map<string, number>();

  constructor(private readonly options: SandboxManagerOptions) {}

  private now(): number {
    return (this.options.now ?? Date.now)();
  }

  private serialize<T>(name: string, task: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(name) ?? Promise.resolve();
    const next = previous.then(task, task);
    this.queues.set(
      name,
      next.catch(() => undefined),
    );
    return next;
  }

  private async run(
    engine: SandboxEngine,
    args: readonly string[],
    timeoutMs: number,
    extra: { input?: string; maxBuffer?: number } = {},
  ): Promise<ContainerCommandResult> {
    return this.options.runner.run(engine.command, args, { timeoutMs, ...extra });
  }

  async engine(): Promise<SandboxEngine> {
    const engine = await this.options.detectEngine();
    if (!engine) {
      throw new SandboxUnavailableError(
        "The sandbox needs Docker or Podman, and neither is running on this computer.",
      );
    }
    return engine;
  }

  /** Returns a running container matching the configuration, creating or recreating it. */
  async ensure(config: SandboxToolsConfig, session: SandboxSessionInfo): Promise<SandboxContainer> {
    const spec = buildSandboxContainerSpec({
      config,
      session,
      home: this.options.home,
      ...(this.options.hostUser ? { hostUser: this.options.hostUser } : {}),
    });
    const engine = await this.engine();
    const preferred = config.backend;
    if (preferred !== "auto" && preferred !== engine.command) {
      throw new SandboxUnavailableError(
        `The sandbox is set to use ${preferred}, but ${engine.command} is the engine running on this computer.`,
      );
    }
    await this.serialize(spec.name, () => this.ensureLocked(engine, spec));
    this.lastUsed.set(spec.name, this.now());
    void this.pruneIdle(engine, config.idleHours, spec.name);
    return { engine, spec };
  }

  private async ensureLocked(engine: SandboxEngine, spec: SandboxContainerSpec): Promise<void> {
    const inspect = await this.run(
      engine,
      [
        "inspect",
        "--format",
        `{{index .Config.Labels "${SANDBOX_HASH_LABEL}"}}|{{.State.Running}}`,
        spec.name,
      ],
      CONTROL_TIMEOUT_MS,
    );
    if (inspect.exitCode === 0) {
      const [hash, running] = inspect.stdout.trim().split("|");
      if (hash === spec.hash) {
        if (running !== "true") {
          const started = await this.run(engine, ["start", spec.name], CONTROL_TIMEOUT_MS);
          if (started.exitCode !== 0) {
            throw new SandboxUnavailableError("The sandbox container could not be started.");
          }
        }
        return;
      }
      // Configuration changed: the old container is discarded and rebuilt.
      await this.run(engine, ["rm", "-f", spec.name], CONTROL_TIMEOUT_MS);
    }
    const makeDir = this.options.makeDir ?? ensureDirectory;
    for (const dir of spec.hostDirsToCreate) await makeDir(dir);
    const created = await this.run(engine, spec.runArgs, CREATE_TIMEOUT_MS);
    if (created.exitCode !== 0) {
      throw new SandboxUnavailableError(
        `The sandbox container could not be created from ${spec.image}.`,
      );
    }
    if (spec.setupCommand) {
      const setup = await this.run(
        engine,
        ["exec", "-w", spec.workdir, spec.name, "sh", "-lc", spec.setupCommand],
        SETUP_TIMEOUT_MS,
      );
      if (setup.exitCode !== 0) {
        // Half-set-up containers are not reused: remove it so the next call starts clean.
        await this.run(engine, ["rm", "-f", spec.name], CONTROL_TIMEOUT_MS);
        const detail = (setup.stderr || setup.stdout).trim().slice(0, 400);
        throw new SandboxUnavailableError(
          `The sandbox setup command failed${detail ? `: ${detail}` : "."}`,
        );
      }
    }
  }

  /** Runs a script in the container, in its working folder. */
  async exec(
    container: SandboxContainer,
    script: string,
    options: SandboxExecOptions,
  ): Promise<ContainerCommandResult> {
    const { engine, spec } = container;
    this.lastUsed.set(spec.name, this.now());
    const args = [
      "exec",
      ...(options.input !== undefined ? ["-i"] : []),
      "-w",
      spec.workdir,
      spec.name,
      "sh",
      options.login ? "-lc" : "-c",
      script,
      ...(options.args ? ["sandbox", ...options.args] : []),
    ];
    return this.run(engine, args, options.timeoutMs, {
      ...(options.input !== undefined ? { input: options.input } : {}),
      ...(options.maxBuffer !== undefined ? { maxBuffer: options.maxBuffer } : {}),
    });
  }

  async list(): Promise<SandboxListEntry[]> {
    const engine = await this.options.detectEngine();
    if (!engine) return [];
    const result = await this.run(
      engine,
      [
        "ps",
        "-a",
        "--filter",
        `label=${SANDBOX_LABEL}=true`,
        "--format",
        `{{.Names}}|{{.State}}|{{.Image}}|{{.Label "${SANDBOX_KEY_LABEL}"}}`,
      ],
      CONTROL_TIMEOUT_MS,
    );
    if (result.exitCode !== 0) return [];
    return result.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [name = "", state = "", image = "", key = ""] = line.split("|");
        return { name, state, image, key };
      });
  }

  /** Removes sandbox containers so they are rebuilt from current settings on next use. */
  async recreateAll(): Promise<number> {
    const engine = await this.options.detectEngine();
    if (!engine) return 0;
    const entries = await this.list();
    for (const entry of entries) {
      await this.serialize(entry.name, async () => {
        await this.run(engine, ["rm", "-f", entry.name], CONTROL_TIMEOUT_MS);
        this.lastUsed.delete(entry.name);
      });
    }
    return entries.length;
  }

  private async pruneIdle(engine: SandboxEngine, idleHours: number, keep: string): Promise<void> {
    if (idleHours <= 0) return;
    const cutoff = this.now() - idleHours * 3_600_000;
    for (const [name, used] of this.lastUsed) {
      if (name === keep || used > cutoff) continue;
      await this.serialize(name, async () => {
        await this.run(engine, ["rm", "-f", name], CONTROL_TIMEOUT_MS);
        this.lastUsed.delete(name);
      }).catch(() => undefined);
    }
  }
}
