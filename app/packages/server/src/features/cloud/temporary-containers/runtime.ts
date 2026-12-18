import { execFile } from "node:child_process";
import type {
  ContainerAction,
  ContainerToolOperation,
  TemporaryContainerListScope,
  TemporaryContainerRuntimeStatus,
} from "@getpaseo/protocol/temporary-containers";

export interface ContainerCommandResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export interface ContainerCommandRunner {
  run(
    command: string,
    args: readonly string[],
    options: { timeoutMs: number; input?: string; maxBuffer?: number },
  ): Promise<ContainerCommandResult>;
}

export function createContainerCommandRunner(): ContainerCommandRunner {
  return {
    run(command, args, options) {
      return new Promise<ContainerCommandResult>((resolve) => {
        const child = execFile(
          command,
          [...args],
          {
            timeout: options.timeoutMs,
            windowsHide: true,
            maxBuffer: options.maxBuffer ?? 256 * 1024,
          },
          (error, stdout, stderr) => {
            if (!error) {
              resolve({ stdout, stderr, exitCode: 0 });
              return;
            }
            const exitCode = typeof error.code === "number" ? error.code : 1;
            resolve({ stdout, stderr, exitCode });
          },
        );
        if (options.input !== undefined) {
          child.stdin?.on("error", () => {});
          child.stdin?.end(options.input);
        }
      });
    },
  };
}

export interface RuntimeContainerRecord {
  id: string;
  name: string;
  image: string;
  state: string;
  status: string;
  ports?: string | null;
  command?: string | null;
  size?: string | null;
  cpuPercent?: number | null;
  memoryUsage?: string | null;
  memoryPercent?: number | null;
  createdAt: string | null;
  expiresAt: string | null;
}

export interface RuntimeListResult {
  status: TemporaryContainerRuntimeStatus;
  containers: RuntimeContainerRecord[];
  diagnostic?: { code: string; message: string };
}

export interface RuntimeCreateInput {
  image: string;
  name: string;
  ttlMinutes: number;
}

export interface RuntimeContainerToolInput {
  containerId: string;
  operation: ContainerToolOperation;
  tail?: number;
  command?: string;
  path?: string;
}

export interface RuntimeContainerToolResult {
  output: string;
  truncated: boolean;
}

/**
 * Host-side container engine boundary. The concrete implementation shells out to
 * Docker or Podman with fixed argv arrays; nothing here interpolates client input
 * into a shell string.
 */
export interface TemporaryContainersRuntime {
  probe(): Promise<TemporaryContainerRuntimeStatus>;
  list(scope?: TemporaryContainerListScope): Promise<RuntimeListResult>;
  create(input: RuntimeCreateInput): Promise<RuntimeContainerRecord>;
  remove(containerId: string): Promise<boolean>;
  action(containerId: string, action: ContainerAction): Promise<boolean>;
  tool(input: RuntimeContainerToolInput): Promise<RuntimeContainerToolResult>;
}

export const TEMPORARY_CONTAINER_LABEL = "lyre.temporary";
export const TEMPORARY_CONTAINER_EXPIRES_LABEL = "lyre.expiresAt";
// Docker Desktop can take several seconds to answer the first CLI request
// after startup. Keep this below the client's 30-second list request budget.
const PROBE_TIMEOUT_MS = 10_000;
const LIST_TIMEOUT_MS = 15_000;
const CREATE_TIMEOUT_MS = 5 * 60_000;
const REMOVE_TIMEOUT_MS = 60_000;
const ACTION_TIMEOUT_MS = 60_000;
const STATS_TIMEOUT_MS = 15_000;
const TOOL_TIMEOUT_MS = 60_000;
const TOOL_OUTPUT_LIMIT = 128 * 1024;
const PROBE_CACHE_MS = 30_000;

export interface ContainerCliRuntimeOptions {
  runner?: ContainerCommandRunner;
  now?: () => Date;
  randomSuffix?: () => string;
}

type EngineCommand = "docker" | "podman";

interface DetectedEngine {
  command: EngineCommand;
  version: string;
}

interface ContainerLabels {
  expiresAt: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(record: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  return "";
}

function readName(record: Record<string, unknown>): string {
  const raw = record.Names ?? record.names ?? record.Name ?? record.name;
  if (Array.isArray(raw)) {
    return typeof raw[0] === "string" ? raw[0].trim() : "";
  }
  if (typeof raw === "string") {
    return raw.replace(/^\//, "").trim();
  }
  return "";
}

/** Ports differ by engine: Docker joins them into one string, Podman may send an array. */
function readPorts(record: Record<string, unknown>): string | null {
  const raw = record.Ports ?? record.ports;
  if (Array.isArray(raw)) {
    const joined = raw.filter((value): value is string => typeof value === "string").join(", ");
    return joined.trim().length > 0 ? joined.trim() : null;
  }
  if (typeof raw === "string" && raw.trim().length > 0) {
    return raw.trim();
  }
  return null;
}

function readOptionalString(record: Record<string, unknown>, ...keys: string[]): string | null {
  const value = readString(record, ...keys);
  return value.length > 0 ? value : null;
}

function parsePercent(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value;
  if (typeof value !== "string") return null;
  const parsed = Number.parseFloat(value.replace("%", "").trim());
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function parseLabelString(raw: string): ContainerLabels {
  let expiresAt: string | null = null;
  for (const pair of raw.split(",")) {
    const separator = pair.indexOf("=");
    if (separator <= 0) continue;
    const key = pair.slice(0, separator).trim();
    const value = pair.slice(separator + 1).trim();
    if (key === TEMPORARY_CONTAINER_EXPIRES_LABEL && value.length > 0) {
      expiresAt = value;
    }
  }
  return { expiresAt };
}

function readLabels(record: Record<string, unknown>): ContainerLabels {
  const raw = record.Labels ?? record.labels;
  if (typeof raw === "string") {
    return parseLabelString(raw);
  }
  if (isRecord(raw)) {
    const value = raw[TEMPORARY_CONTAINER_EXPIRES_LABEL];
    return { expiresAt: typeof value === "string" && value.length > 0 ? value : null };
  }
  return { expiresAt: null };
}

function normalizeCreatedAt(raw: unknown): string | null {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed.length === 0) return null;
    const parsed = Date.parse(trimmed);
    return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
  }
  if (typeof raw === "number" && Number.isFinite(raw)) {
    const milliseconds = raw > 1e12 ? raw : raw * 1000;
    const date = new Date(milliseconds);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  return null;
}

function normalizeContainerRecord(value: unknown): RuntimeContainerRecord | null {
  if (!isRecord(value)) return null;
  const id = readString(value, "ID", "Id", "id");
  const name = readName(value);
  if (id.length === 0 || name.length === 0) {
    return null;
  }
  const labels = readLabels(value);
  const ports = readPorts(value);
  return {
    id,
    name,
    image: readString(value, "Image", "image"),
    state: readString(value, "State", "state").toLowerCase(),
    status: readString(value, "Status", "status"),
    ...(ports ? { ports } : {}),
    ...(readOptionalString(value, "Command", "command")
      ? { command: readString(value, "Command", "command") }
      : {}),
    ...(readOptionalString(value, "Size", "size")
      ? { size: readString(value, "Size", "size") }
      : {}),
    createdAt: normalizeCreatedAt(value.CreatedAt ?? value.createdAt ?? value.Created),
    expiresAt: labels.expiresAt,
  };
}

interface RuntimeStatsRecord {
  id: string;
  name: string;
  cpuPercent: number | null;
  memoryUsage: string | null;
  memoryPercent: number | null;
}

function normalizeStatsRecord(value: unknown): RuntimeStatsRecord | null {
  if (!isRecord(value)) return null;
  const id = readString(value, "ID", "Id", "id", "ContainerID");
  const name = readString(value, "Name", "Names", "name", "names").replace(/^\//, "");
  if (id.length === 0 && name.length === 0) return null;
  return {
    id,
    name,
    cpuPercent: parsePercent(value.CPUPerc ?? value.CPU ?? value.cpu_percent),
    memoryUsage: readOptionalString(value, "MemUsage", "MemUsageBytes", "mem_usage"),
    memoryPercent: parsePercent(value.MemPerc ?? value.MemPercent ?? value.mem_percent),
  };
}

function parseStatsOutput(command: EngineCommand, stdout: string): RuntimeStatsRecord[] {
  const values: unknown[] = [];
  if (command === "podman") {
    try {
      const parsed: unknown = JSON.parse(stdout);
      if (Array.isArray(parsed)) values.push(...parsed);
    } catch {
      return [];
    }
  } else {
    for (const line of stdout.split(/\r?\n/)) {
      if (!line.trim()) continue;
      try {
        values.push(JSON.parse(line));
      } catch {
        // A malformed runtime line is ignored; other containers remain useful.
      }
    }
  }
  return values
    .map(normalizeStatsRecord)
    .filter((record): record is RuntimeStatsRecord => record !== null);
}

function mergeStats(
  containers: RuntimeContainerRecord[],
  stats: RuntimeStatsRecord[],
): RuntimeContainerRecord[] {
  const byId = new Map(stats.filter((item) => item.id).map((item) => [item.id, item]));
  const byName = new Map(stats.filter((item) => item.name).map((item) => [item.name, item]));
  return containers.map((container) => {
    const match = byId.get(container.id) ?? byName.get(container.name);
    if (!match) return container;
    return {
      ...container,
      ...(match.cpuPercent !== null ? { cpuPercent: match.cpuPercent } : {}),
      ...(match.memoryUsage ? { memoryUsage: match.memoryUsage } : {}),
      ...(match.memoryPercent !== null ? { memoryPercent: match.memoryPercent } : {}),
    };
  });
}

function environmentNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.split("=", 1)[0] ?? "")
    .filter(Boolean)
    .slice(0, 500);
}

function sanitizeInspection(stdout: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return "The container runtime returned inspection data that could not be parsed.";
  }
  const source = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!isRecord(source)) return "No inspection data was returned.";
  const config = isRecord(source.Config) ? source.Config : {};
  const state = isRecord(source.State) ? source.State : {};
  const networkSettings = isRecord(source.NetworkSettings) ? source.NetworkSettings : {};
  const networks = isRecord(networkSettings.Networks) ? networkSettings.Networks : {};
  const safeNetworks = Object.fromEntries(
    Object.entries(networks).map(([name, value]) => {
      const network = isRecord(value) ? value : {};
      return [name, { IPAddress: readString(network, "IPAddress", "ip_address") }];
    }),
  );
  const mounts = Array.isArray(source.Mounts)
    ? source.Mounts.filter(isRecord)
        .slice(0, 200)
        .map((mount) => ({
          Type: readString(mount, "Type", "type"),
          Destination: readString(mount, "Destination", "destination"),
          ReadOnly: mount.RW === false || mount.ReadOnly === true,
        }))
    : [];
  const labels = isRecord(config.Labels) ? Object.keys(config.Labels).slice(0, 500) : [];
  return JSON.stringify(
    {
      Id: readString(source, "Id", "ID"),
      Name: readName(source),
      Created: readString(source, "Created"),
      Image: readString(source, "Image"),
      Path: readString(source, "Path"),
      Args: Array.isArray(source.Args) ? source.Args.slice(0, 200) : [],
      State: state,
      Config: {
        Hostname: readString(config, "Hostname"),
        User: readString(config, "User"),
        WorkingDir: readString(config, "WorkingDir"),
        Entrypoint: config.Entrypoint ?? null,
        Cmd: config.Cmd ?? null,
        EnvironmentVariables: environmentNames(config.Env),
        LabelKeys: labels,
      },
      Ports: networkSettings.Ports ?? null,
      Networks: safeNetworks,
      Mounts: mounts,
    },
    null,
    2,
  );
}

function boundToolOutput(output: string): RuntimeContainerToolResult {
  if (output.length <= TOOL_OUTPUT_LIMIT) return { output, truncated: false };
  return { output: output.slice(0, TOOL_OUTPUT_LIMIT), truncated: true };
}

function parseDockerListOutput(stdout: string): RuntimeContainerRecord[] {
  const records: RuntimeContainerRecord[] = [];
  for (const line of stdout.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      continue;
    }
    const record = normalizeContainerRecord(parsed);
    if (record) records.push(record);
    if (records.length >= 100) break;
  }
  return records;
}

function parsePodmanListOutput(stdout: string): RuntimeContainerRecord[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const records: RuntimeContainerRecord[] = [];
  for (const entry of parsed) {
    const record = normalizeContainerRecord(entry);
    if (record) records.push(record);
    if (records.length >= 100) break;
  }
  return records;
}

function generateContainerName(randomSuffix: () => string): string {
  return `amble-tmp-${randomSuffix()}`;
}

function defaultRandomSuffix(): string {
  return Math.random().toString(36).slice(2, 8);
}

/**
 * Docker/Podman adapter. Detection prefers Docker, then Podman, and is cached
 * briefly so a settings page refresh does not spawn probes on every render.
 */
export class ContainerCliRuntime implements TemporaryContainersRuntime {
  private readonly runner: ContainerCommandRunner;
  private readonly now: () => Date;
  private readonly randomSuffix: () => string;
  private detected: DetectedEngine | null = null;
  private detectedAt = 0;

  constructor(options: ContainerCliRuntimeOptions = {}) {
    this.runner = options.runner ?? createContainerCommandRunner();
    this.now = options.now ?? (() => new Date());
    this.randomSuffix = options.randomSuffix ?? defaultRandomSuffix;
  }

  async probe(): Promise<TemporaryContainerRuntimeStatus> {
    const engine = await this.detect();
    if (!engine) {
      return { available: false, runtime: null, version: null };
    }
    return { available: true, runtime: engine.command, version: engine.version };
  }

  async list(scope: TemporaryContainerListScope = "temporary"): Promise<RuntimeListResult> {
    const engine = await this.detect();
    if (!engine) {
      return { status: { available: false, runtime: null, version: null }, containers: [] };
    }
    // Inventory scopes drop the Amble label filter. `all` also includes stopped
    // containers, while the temporary scope keeps the exact filtered listing that
    // the create/remove flow depends on.
    const listArgs =
      scope === "running" || scope === "all"
        ? [
            "ps",
            ...(scope === "all" ? ["-a"] : []),
            "--size",
            ...(engine.command === "docker" ? ["--format", "{{json .}}"] : ["--format", "json"]),
          ]
        : [
            "ps",
            "-a",
            "--filter",
            `label=${TEMPORARY_CONTAINER_LABEL}=true`,
            ...(engine.command === "docker" ? ["--format", "{{json .}}"] : ["--format", "json"]),
          ];
    const result = await this.runner.run(engine.command, listArgs, { timeoutMs: LIST_TIMEOUT_MS });
    if (result.exitCode !== 0) {
      return {
        status: { available: true, runtime: engine.command, version: engine.version },
        containers: [],
        diagnostic: {
          code: "LIST_FAILED",
          message:
            scope === "temporary"
              ? "The host could not list temporary containers."
              : "The host could not list containers.",
        },
      };
    }
    let containers =
      engine.command === "docker"
        ? parseDockerListOutput(result.stdout)
        : parsePodmanListOutput(result.stdout);
    if (scope === "running" || scope === "all") {
      const statsResult = await this.runner.run(
        engine.command,
        engine.command === "docker"
          ? ["stats", "--no-stream", "--format", "{{json .}}"]
          : ["stats", "--no-stream", "--format", "json"],
        { timeoutMs: STATS_TIMEOUT_MS },
      );
      if (statsResult.exitCode === 0) {
        containers = mergeStats(containers, parseStatsOutput(engine.command, statsResult.stdout));
      }
    }
    return {
      status: { available: true, runtime: engine.command, version: engine.version },
      containers,
    };
  }

  async create(input: RuntimeCreateInput): Promise<RuntimeContainerRecord> {
    const engine = await this.detect();
    if (!engine) {
      throw new Error("No container runtime is available");
    }
    const name = input.name.length > 0 ? input.name : generateContainerName(this.randomSuffix);
    const expiresAt = new Date(this.now().getTime() + input.ttlMinutes * 60_000).toISOString();
    const result = await this.runner.run(
      engine.command,
      [
        "run",
        "-d",
        "--rm",
        "--label",
        `${TEMPORARY_CONTAINER_LABEL}=true`,
        "--label",
        `${TEMPORARY_CONTAINER_EXPIRES_LABEL}=${expiresAt}`,
        "--name",
        name,
        input.image,
        "sleep",
        String(input.ttlMinutes * 60),
      ],
      { timeoutMs: CREATE_TIMEOUT_MS },
    );
    if (result.exitCode !== 0) {
      throw new Error("The container runtime refused to create the container");
    }
    const createdId = result.stdout.trim().split(/\r?\n/)[0]?.trim() ?? "";
    const listed = await this.list();
    const record =
      listed.containers.find((container) => container.id === createdId) ??
      listed.containers.find((container) => container.name === name);
    if (!record) {
      throw new Error("The created container could not be verified");
    }
    return record;
  }

  async remove(containerId: string): Promise<boolean> {
    const engine = await this.detect();
    if (!engine) {
      throw new Error("No container runtime is available");
    }
    const owned = await this.runner.run(
      engine.command,
      [
        "ps",
        "-a",
        "--filter",
        `id=${containerId}`,
        "--filter",
        `label=${TEMPORARY_CONTAINER_LABEL}=true`,
        ...(engine.command === "docker" ? ["--format", "{{json .}}"] : ["--format", "json"]),
      ],
      { timeoutMs: LIST_TIMEOUT_MS },
    );
    if (owned.exitCode !== 0) {
      throw new Error("The container could not be inspected");
    }
    const matches =
      engine.command === "docker"
        ? parseDockerListOutput(owned.stdout)
        : parsePodmanListOutput(owned.stdout);
    if (matches.length === 0) {
      return false;
    }
    const result = await this.runner.run(engine.command, ["rm", "-f", containerId], {
      timeoutMs: REMOVE_TIMEOUT_MS,
    });
    return result.exitCode === 0;
  }

  async action(containerId: string, action: ContainerAction): Promise<boolean> {
    const engine = await this.detect();
    if (!engine) {
      throw new Error("No container runtime is available");
    }
    const args = action === "remove" ? ["rm", "-f", containerId] : [action, containerId];
    const result = await this.runner.run(engine.command, args, { timeoutMs: ACTION_TIMEOUT_MS });
    return result.exitCode === 0;
  }

  async tool(input: RuntimeContainerToolInput): Promise<RuntimeContainerToolResult> {
    const engine = await this.detect();
    if (!engine) throw new Error("No container runtime is available");
    let args: string[];
    switch (input.operation) {
      case "logs":
        args = ["logs", "--tail", String(input.tail ?? 200), input.containerId];
        break;
      case "inspect":
        args = ["inspect", input.containerId];
        break;
      case "exec":
        args = ["exec", input.containerId, "sh", "-lc", input.command ?? ""];
        break;
      case "list-files":
        args = ["exec", input.containerId, "ls", "-la", "--", input.path ?? "/"];
        break;
      case "read-file":
        args = [
          "exec",
          input.containerId,
          "head",
          "-c",
          String(TOOL_OUTPUT_LIMIT),
          "--",
          input.path ?? "/",
        ];
        break;
    }
    const result = await this.runner.run(engine.command, args, { timeoutMs: TOOL_TIMEOUT_MS });
    const combined = [result.stdout, result.stderr].filter(Boolean).join("\n").trimEnd();
    if (result.exitCode !== 0) throw new Error("The container tool command failed");
    return boundToolOutput(
      input.operation === "inspect" ? sanitizeInspection(result.stdout) : combined,
    );
  }

  /** The detected engine command, for callers that run their own fixed argv (agent sandboxes). */
  async engine(): Promise<{ command: "docker" | "podman"; version: string } | null> {
    return this.detect();
  }

  private async detect(): Promise<DetectedEngine | null> {
    const now = this.now().getTime();
    if (this.detected && now - this.detectedAt < PROBE_CACHE_MS) {
      return this.detected;
    }
    const probe = await this.detectEngine();
    this.detected = probe;
    this.detectedAt = now;
    return probe;
  }

  private async detectEngine(): Promise<DetectedEngine | null> {
    for (const command of ["docker", "podman"] as const) {
      const result = await this.runner.run(
        command,
        ["version", "--format", "{{.Server.Version}}"],
        { timeoutMs: PROBE_TIMEOUT_MS },
      );
      if (result.exitCode === 0) {
        const version = result.stdout.trim().split(/\r?\n/)[0]?.trim() ?? "";
        return { command, version: version.length > 0 ? version : "unknown" };
      }
    }
    return null;
  }
}
