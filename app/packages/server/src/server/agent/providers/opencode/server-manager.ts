// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { stat } from "node:fs/promises";
import net from "node:net";
import { createRequire } from "node:module";
import path from "node:path";
import type { Logger } from "pino";

import { findExecutable } from "../../../../executable-resolution/executable-resolution.js";
import type { LaunchWrap } from "../../../../utils/launch-wrap.js";
import {
  spawnProcess,
  waitForSpawnedPid,
  type SpawnProcessOptions,
} from "../../../../utils/spawn.js";
import { terminateWithTreeKill, type ProcessTerminator } from "../../../../utils/tree-kill.js";
import type { ManagedProcessRegistry } from "../../../managed-processes/managed-processes.js";
import { stopWithDaemon } from "../../../managed-processes/exit-guard.js";
import { resolveOpenCodeShimTarget } from "./windows-shim.js";
import {
  defaultProviderExecutableError,
  createProviderEnv,
  resolveProviderCommandPrefix,
  type ProviderRuntimeSettings,
} from "../../provider-launch-config.js";
import { DIRECT_KEY_SOURCES } from "@amble/protocol/direct-key-sources";
import { resolveOpenCodeHomeDir } from "./paths.js";
import { openCodeAccountError } from "./accounts.js";
import { openCodeStorageError } from "./storage-error.js";
import {
  appendOutputTail,
  openCodeExitAccountDiagnostic,
  OpenCodeServerExitError,
} from "./exit-diagnostic.js";
import {
  OpenCodeEventConsumer,
  type OpenCodeEventConsumerFactory,
  type OpenCodeEventSource,
  type OpenCodeServerUnreachableError,
} from "./event-consumer.js";

/** Budget for the OpenCode HTTP server to become usable after spawn. */
export const OPENCODE_SERVER_STARTUP_TIMEOUT_MS = 30_000;
/** One stalled SSE attempt plus enough time for the consumer's retry. */
export const OPENCODE_EVENT_STREAM_READY_TIMEOUT_MS = 45_000;
/** Preserve the existing OpenCode content while pinning one named profile's key. */
export function mergeDirectOpenCodeKeyConfig(
  existingConfigContent: string | undefined,
  directProvider: string | undefined,
  directKeyEnv: string | undefined,
  launchEnv: Record<string, string>,
): string | undefined {
  if (!directProvider) return existingConfigContent;
  const source = DIRECT_KEY_SOURCES.find(
    (entry) =>
      entry.agent === "opencode" &&
      entry.modelProvider === directProvider &&
      entry.env === directKeyEnv,
  );
  if (!source) throw new Error("Named OpenCode provider source is unavailable.");
  const directKey = launchEnv[source.env];
  if (!directKey) throw new Error("Named OpenCode provider key is unavailable.");
  const config = existingConfigContent
    ? (JSON.parse(existingConfigContent) as Record<string, unknown>)
    : {};
  const providers = (config.provider ?? {}) as Record<string, unknown>;
  const provider = (providers[directProvider] ?? {}) as Record<string, unknown>;
  return JSON.stringify({
    ...config,
    // A named API profile cannot spend an unrelated native account through a
    // default model, auxiliary model or another configured provider.
    enabled_providers: [directProvider],
    provider: {
      ...providers,
      [directProvider]: {
        ...provider,
        options: { ...((provider.options ?? {}) as Record<string, unknown>), apiKey: directKey },
      },
    },
  });
}

const OPENCODE_SERVER_GRACEFUL_SHUTDOWN_TIMEOUT_MS = 5_000;
const OPENCODE_SERVER_FORCE_SHUTDOWN_TIMEOUT_MS = 1_000;
export const OPENCODE_SERVER_IDLE_TIMEOUT_MS = 60_000;

export interface OpenCodeServerAcquisition {
  environment: Record<string, string>;
  server: { port: number; url: string };
  events: OpenCodeEventSource;
  release: () => Promise<void>;
}

/** How a session's own server starts: the session's environment, behind the session's wrap. */
export interface OpenCodeDedicatedLaunch {
  env: Record<string, string>;
  wrap?: LaunchWrap;
}

export interface OpenCodeServerManagerLike {
  acquireCurrent(signal?: AbortSignal): Promise<OpenCodeServerAcquisition>;
  /** Optional: start the shared server once so the first agent avoids the cold start. */
  warm?(signal?: AbortSignal): Promise<void>;
  acquireNew(signal?: AbortSignal): Promise<OpenCodeServerAcquisition>;
  acquireDedicated(launch: OpenCodeDedicatedLaunch): Promise<OpenCodeServerAcquisition>;
  acquireExisting(url: string): OpenCodeServerAcquisition | null;
  shutdown(): Promise<void>;
}

export interface OpenCodeServerGeneration {
  environment: Record<string, string>;
  process: ChildProcess;
  port: number;
  url: string;
  refCount: number;
  retired: boolean;
  ready: Promise<void>;
  listening: boolean;
  stdoutBytes: number;
  stderrBytes: number;
  stopReason?: "idle" | "retired" | "shutdown" | "startup-failure" | "unreachable";
  /** Its port kept refusing connections after it was ready; never hand it out again. */
  unreachable?: boolean;
  events: OpenCodeEventConsumer;
  managedProcessId?: string;
  managedProcessRecord?: Promise<{ id: string } | null>;
}

export type OpenCodePortAllocator = () => Promise<number>;
export type OpenCodeCommandPrefixResolver = () => Promise<{ command: string; args: string[] }>;
export type OpenCodeServerProcessSpawner = (
  command: string,
  args: string[],
  options: SpawnProcessOptions,
) => ChildProcess;

export interface OpenCodeServerManagerOptions {
  logger: Logger;
  baseEnv?: SpawnProcessOptions["baseEnv"];
  runtimeSettings?: ProviderRuntimeSettings;
  managedProcesses?: ManagedProcessRegistry;
  terminateProcess?: ProcessTerminator;
  portAllocator?: OpenCodePortAllocator;
  resolveCommandPrefix?: OpenCodeCommandPrefixResolver;
  resolveHomeDir?: () => string;
  spawnServerProcess?: OpenCodeServerProcessSpawner;
  createEventSource?: OpenCodeEventConsumerFactory;
  decorateServerEnv?: (env: Record<string, string>) => Record<string, string>;
}

interface RuntimeSettingsMismatch {
  existingRuntimeSettingsFingerprint: string;
  requestedRuntimeSettingsFingerprint: string;
  differingFields: string[];
  differingEnvKeys: string[];
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, entry]) => entry !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, entry]) => `${JSON.stringify(key)}:${canonicalJson(entry)}`);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function fingerprintRuntimeSettings(settings: ProviderRuntimeSettings | undefined): string {
  return createHash("sha256")
    .update(canonicalJson(settings ?? {}))
    .digest("hex")
    .slice(0, 12);
}

function differingKeys(
  existing: Record<string, unknown> | undefined,
  requested: Record<string, unknown> | undefined,
): string[] {
  const keys = new Set([...Object.keys(existing ?? {}), ...Object.keys(requested ?? {})]);
  return [...keys]
    .filter((key) => canonicalJson(existing?.[key]) !== canonicalJson(requested?.[key]))
    .sort();
}

/**
 * Names which runtime settings differ without exposing their values: env values and command
 * arguments can carry credentials and must never reach the daemon log.
 */
function describeRuntimeSettingsMismatch(
  existing: ProviderRuntimeSettings | undefined,
  requested: ProviderRuntimeSettings | undefined,
): RuntimeSettingsMismatch {
  return {
    existingRuntimeSettingsFingerprint: fingerprintRuntimeSettings(existing),
    requestedRuntimeSettingsFingerprint: fingerprintRuntimeSettings(requested),
    differingFields: differingKeys(existing, requested),
    differingEnvKeys: differingKeys(existing?.env, requested?.env),
  };
}

export class OpenCodeServerManager implements OpenCodeServerManagerLike {
  private static readonly instances = new Map<string, OpenCodeServerManager>();
  private static exitHandlerRegistered = false;
  private currentServer: OpenCodeServerGeneration | null = null;
  private retiredServers = new Set<OpenCodeServerGeneration>();
  private startPromise: Promise<OpenCodeServerGeneration> | null = null;
  private newServerPromise: Promise<OpenCodeServerGeneration> | null = null;
  /** Startups that have not yet produced a generation; shutdown waits for them. */
  private readonly pendingStarts = new Set<Promise<OpenCodeServerGeneration>>();
  /**
   * Counts shutdowns. An operation that can start a server records the epoch it began in, and
   * spawning refuses once a shutdown has passed, so no process starts after cleanup returns. The
   * manager is a process-wide singleton, so operations that begin after shutdown still start.
   */
  private epoch = 0;
  private idleTimer?: ReturnType<typeof setTimeout>;
  private readonly idleShutdowns = new Set<Promise<void>>();
  private readonly logger: Logger;
  private readonly baseEnv?: SpawnProcessOptions["baseEnv"];
  private readonly runtimeSettings?: ProviderRuntimeSettings;
  private readonly runtimeSettingsKey: string;
  private readonly managedProcesses?: ManagedProcessRegistry;
  private readonly terminateProcess: ProcessTerminator;
  private readonly portAllocator: OpenCodePortAllocator;
  private readonly resolveCommandPrefix: OpenCodeCommandPrefixResolver;
  private readonly resolveHomeDir: () => string;
  private readonly spawnServerProcess: OpenCodeServerProcessSpawner;
  /** Injected spawners return stand-ins whose PIDs must never be signalled. */
  private readonly ownsRealProcesses: boolean;
  private readonly createEventSource: OpenCodeEventConsumerFactory;
  private readonly decorateServerEnv?: (env: Record<string, string>) => Record<string, string>;

  constructor(options: OpenCodeServerManagerOptions) {
    this.logger = options.logger;
    this.baseEnv = options.baseEnv;
    this.runtimeSettings = options.runtimeSettings;
    this.runtimeSettingsKey = JSON.stringify(this.runtimeSettings ?? {});
    this.managedProcesses = options.managedProcesses;
    this.terminateProcess = options.terminateProcess ?? terminateWithTreeKill;
    this.portAllocator = options.portAllocator ?? findAvailablePort;
    this.resolveCommandPrefix =
      options.resolveCommandPrefix ??
      (() => resolveProviderCommandPrefix(this.runtimeSettings?.command, resolveOpenCodeBinary));
    this.resolveHomeDir = options.resolveHomeDir ?? resolveOpenCodeHomeDir;
    this.spawnServerProcess = options.spawnServerProcess ?? spawnProcess;
    this.ownsRealProcesses = !options.spawnServerProcess;
    this.createEventSource =
      options.createEventSource ?? ((input) => new OpenCodeEventConsumer(input));
    this.decorateServerEnv = options.decorateServerEnv;
  }

  static getInstance(
    logger: Logger,
    runtimeSettings?: ProviderRuntimeSettings,
    options: Omit<OpenCodeServerManagerOptions, "logger" | "runtimeSettings"> = {},
  ): OpenCodeServerManager {
    const nextSettingsKey = JSON.stringify(runtimeSettings ?? {});
    let instance = OpenCodeServerManager.instances.get(nextSettingsKey);
    if (!instance) {
      const previous = Array.from(OpenCodeServerManager.instances.values()).at(-1);
      if (previous) {
        logger.warn(
          describeRuntimeSettingsMismatch(previous.runtimeSettings, runtimeSettings),
          "OpenCode server manager already initialized with different runtime settings",
        );
      }
      // A newly installed command must not reuse a manager created during missing-
      // binary discovery. Existing clients retain their manager and running sessions.
      instance = new OpenCodeServerManager({
        logger,
        runtimeSettings,
        ...options,
      });
      OpenCodeServerManager.instances.set(nextSettingsKey, instance);
      OpenCodeServerManager.registerExitHandler();
    }
    return instance;
  }

  private static registerExitHandler(): void {
    if (OpenCodeServerManager.exitHandlerRegistered) {
      return;
    }
    OpenCodeServerManager.exitHandlerRegistered = true;

    const cleanup = () => {
      for (const instance of OpenCodeServerManager.instances.values()) void instance.shutdown();
    };

    process.on("exit", cleanup);
    process.on("SIGTERM", cleanup);
    process.on("SIGINT", cleanup);
  }

  async acquireCurrent(signal?: AbortSignal): Promise<OpenCodeServerAcquisition> {
    signal?.throwIfAborted();
    const server = await waitForServerAcquisition(this.getCurrentServer(), signal);
    signal?.throwIfAborted();
    return this.acquireServer(server);
  }

  async acquireNew(signal?: AbortSignal): Promise<OpenCodeServerAcquisition> {
    signal?.throwIfAborted();
    const server = await waitForServerAcquisition(this.getNewServer(), signal);
    signal?.throwIfAborted();
    return this.acquireServer(server);
  }

  async acquireDedicated(launch: OpenCodeDedicatedLaunch): Promise<OpenCodeServerAcquisition> {
    const server = await this.startServer({ launch, epoch: this.epoch });
    server.retired = true;
    this.retiredServers.add(server);
    const acquisition = this.acquireServer(server);
    try {
      await server.ready;
      return acquisition;
    } catch (error) {
      await acquisition.release();
      throw error;
    }
  }

  acquireExisting(url: string): OpenCodeServerAcquisition | null {
    const server = this.findLiveServerByUrl(url);
    return server ? this.acquireServer(server) : null;
  }

  async warm(signal?: AbortSignal): Promise<void> {
    await waitForServerAcquisition(this.getCurrentServer(), signal);
  }

  private findLiveServerByUrl(url: string): OpenCodeServerGeneration | null {
    const servers = [
      ...(this.currentServer ? [this.currentServer] : []),
      ...Array.from(this.retiredServers),
    ];
    return servers.find((server) => server.url === url && this.isServerLive(server)) ?? null;
  }

  private isServerLive(server: OpenCodeServerGeneration): boolean {
    return (
      !server.unreachable &&
      !server.process.killed &&
      server.process.exitCode === null &&
      server.process.signalCode === null
    );
  }

  private acquireServer(server: OpenCodeServerGeneration): OpenCodeServerAcquisition {
    if (server === this.currentServer) this.clearIdleTimer();
    server.refCount += 1;
    let releasePromise: Promise<void> | null = null;
    return {
      server: { port: server.port, url: server.url },
      events: server.events,
      environment: server.environment,
      release: async () => {
        if (releasePromise) {
          return releasePromise;
        }
        releasePromise = this.releaseServer(server);
        return releasePromise;
      },
    };
  }

  private async releaseServer(server: OpenCodeServerGeneration): Promise<void> {
    server.refCount = Math.max(0, server.refCount - 1);
    if (server.refCount > 0) {
      return;
    }

    if (this.currentServer === server && !server.retired) {
      this.clearIdleTimer();
      this.idleTimer = setTimeout(() => {
        this.idleTimer = undefined;
        if (this.currentServer !== server || server.refCount !== 0) return;
        this.currentServer = null;
        server.retired = true;
        const cleanup = this.killServer(server, "idle")
          .catch((err) => this.logger.warn({ err }, "OpenCode idle server cleanup failed"))
          .finally(() => this.idleShutdowns.delete(cleanup));
        this.idleShutdowns.add(cleanup);
      }, OPENCODE_SERVER_IDLE_TIMEOUT_MS);
      this.idleTimer.unref();
      return;
    }
    if (!server.retired) {
      return;
    }

    this.retiredServers.delete(server);
    this.logger.info(generationLogContext(server), "OpenCode server generation released");
    await this.killServer(server, "retired");
  }

  private async getNewServer(): Promise<OpenCodeServerGeneration> {
    if (this.newServerPromise) {
      return this.newServerPromise;
    }

    const epoch = this.epoch;
    this.newServerPromise = Promise.resolve()
      .then(async () => {
        await this.rotateCurrentServer();
        const server = await this.startServer({ epoch });
        if (!server.retired) {
          this.currentServer = server;
        }
        await server.ready;
        return server;
      })
      .finally(() => {
        this.newServerPromise = null;
      });
    return this.newServerPromise;
  }

  private async getCurrentServer(): Promise<OpenCodeServerGeneration> {
    if (this.newServerPromise) {
      return this.newServerPromise;
    }

    if (this.startPromise) {
      const server = await this.startPromise;
      await server.ready;
      return server;
    }

    if (this.currentServer && this.isServerLive(this.currentServer)) {
      await this.currentServer.ready;
      return this.currentServer;
    }

    this.startPromise = this.startServer({ epoch: this.epoch }).then((server) => {
      if (!server.retired) {
        this.currentServer = server;
      }
      return server;
    });
    const currentStart = this.startPromise;
    const result = await currentStart.finally(() => {
      if (this.startPromise === currentStart) {
        this.startPromise = null;
      }
    });
    await result.ready;
    return result;
  }

  private async rotateCurrentServer(): Promise<void> {
    this.clearIdleTimer();
    const existing = this.currentServer;
    if (existing) {
      existing.retired = true;
      this.retiredServers.add(existing);
      this.currentServer = null;
      this.logger.info(generationLogContext(existing), "OpenCode server generation retired");
      await this.cleanupRetiredServers();
    }
    if (this.startPromise) {
      const pending = await this.startPromise;
      pending.retired = true;
      this.retiredServers.add(pending);
      this.currentServer = null;
      this.logger.info(generationLogContext(pending), "OpenCode server generation retired");
      await this.cleanupRetiredServers();
    }
  }

  /**
   * The process can die without its exit reaching us, which leaves its port refusing every
   * connection. Retire it so the next acquisition starts a fresh server; sessions still
   * holding it release it when they move, and the last release stops the process tree.
   */
  private retireUnreachableServer(
    server: OpenCodeServerGeneration,
    error: OpenCodeServerUnreachableError,
  ): void {
    if (server.unreachable) return;
    server.unreachable = true;
    server.stopReason ??= "unreachable";
    if (this.currentServer === server) {
      this.clearIdleTimer();
      this.currentServer = null;
    }
    server.retired = true;
    this.retiredServers.add(server);
    this.logger.warn(
      { ...generationLogContext(server), err: error },
      "OpenCode server generation retired after it stopped accepting connections",
    );
    if (server.refCount === 0) {
      this.retiredServers.delete(server);
      const cleanup = this.killServer(server, "unreachable")
        .catch((err) => this.logger.warn({ err }, "OpenCode unreachable server cleanup failed"))
        .finally(() => this.idleShutdowns.delete(cleanup));
      this.idleShutdowns.add(cleanup);
    }
  }

  private resolveServerEnvironment(launchEnv?: Record<string, string>) {
    const sourceEnv = { ...this.runtimeSettings?.env, ...launchEnv };
    const existingConfigContent =
      launchEnv?.OPENCODE_CONFIG_CONTENT ??
      this.runtimeSettings?.env?.OPENCODE_CONFIG_CONTENT ??
      (typeof this.baseEnv?.OPENCODE_CONFIG_CONTENT === "string"
        ? this.baseEnv.OPENCODE_CONFIG_CONTENT
        : process.env.OPENCODE_CONFIG_CONTENT);
    // SDK options.apiKey takes precedence over OpenCode's global auth.json.
    const profileConfigContent = mergeDirectOpenCodeKeyConfig(
      existingConfigContent,
      sourceEnv.AMBLE_DIRECT_OPENCODE_PROVIDER,
      sourceEnv.AMBLE_DIRECT_OPENCODE_KEY_ENV,
      sourceEnv,
    );
    const profileEnv: Record<string, string> = profileConfigContent
      ? { OPENCODE_CONFIG_CONTENT: profileConfigContent }
      : {};
    const bridgeEnv = this.decorateServerEnv?.(profileEnv) ?? profileEnv;
    return createProviderEnv({
      baseEnv: this.baseEnv,
      runtimeSettings: this.runtimeSettings,
      overlays: [launchEnv, bridgeEnv],
    });
  }

  private startServer(options: {
    launch?: OpenCodeDedicatedLaunch;
    epoch: number;
  }): Promise<OpenCodeServerGeneration> {
    const start = this.spawnServer(options);
    this.pendingStarts.add(start);
    const forget = () => this.pendingStarts.delete(start);
    start.then(forget, forget);
    return start;
  }

  private async spawnServer(options: {
    launch?: OpenCodeDedicatedLaunch;
    epoch: number;
  }): Promise<OpenCodeServerGeneration> {
    const launchEnv = options.launch?.env;
    const nativeAccount = Boolean(
      launchEnv?.AMBLE_OPENCODE_ACCOUNT_HOME ??
      this.runtimeSettings?.env?.AMBLE_OPENCODE_ACCOUNT_HOME,
    );
    try {
      const port = await this.portAllocator();
      const url = `http://127.0.0.1:${port}`;
      const launchPrefix = await this.resolveCommandPrefix();
      const serverArgs = [...launchPrefix.args, "serve", "--port", String(port)];
      // Use a neutral OpenCode home as the server cwd. Launching from the user's
      // home directory causes OpenCode to treat it as the default workspace and
      // index the entire home tree.
      const serverCwd = this.resolveHomeDir();
      mkdirSync(serverCwd, { recursive: true });

      const environment = this.resolveServerEnvironment(launchEnv);
      if (options.epoch !== this.epoch) throw new Error("OpenCode server manager shut down");
      const serverProcess = this.spawnServerProcess(launchPrefix.command, serverArgs, {
        cwd: serverCwd,
        detached: process.platform !== "win32",
        stdio: ["ignore", "pipe", "pipe"],
        baseEnv: environment,
        wrap: options.launch?.wrap,
      });
      if (this.ownsRealProcesses) stopWithDaemon(serverProcess);
      const managedProcessRecord = this.recordManagedServerProcess({
        process: serverProcess,
        command: launchPrefix.command,
        args: serverArgs,
        port,
      });
      let resolveProcessExit!: (error: Error) => void;
      const processExit = new Promise<Error>((resolve) => {
        resolveProcessExit = resolve;
      });
      let resolveListening!: () => void;
      let rejectListening!: (error: Error) => void;
      const ready = new Promise<void>((resolve, reject) => {
        resolveListening = resolve;
        rejectListening = reject;
      });
      const server: OpenCodeServerGeneration = {
        environment,
        process: serverProcess,
        port,
        url,
        refCount: 0,
        listening: false,
        stdoutBytes: 0,
        stderrBytes: 0,
        retired: false,
        ready: Promise.resolve(),
        events: this.createEventSource({
          serverUrl: url,
          processExit,
          logger: this.logger,
          listening: ready,
          onUnreachable: (error) => this.retireUnreachableServer(server, error),
        }),
        managedProcessRecord,
      };
      this.logger.info(
        { ...generationLogContext(server), dedicated: options.launch !== undefined },
        "OpenCode server generation started",
      );
      void managedProcessRecord.then((record) => {
        if (record && server.managedProcessRecord === managedProcessRecord) {
          server.managedProcessId = record.id;
        }
        return undefined;
      });

      let started = false;
      let settled = false;
      let stderrBuffer = "";
      let stdoutBuffer = "";
      let readinessTail = "";
      let outputTail = "";
      const STARTUP_BUFFER_CAP = 8192;
      const appendCapped = (current: string, chunk: string): string => {
        if (current.length >= STARTUP_BUFFER_CAP) {
          return current;
        }
        const remaining = STARTUP_BUFFER_CAP - current.length;
        return current + chunk.slice(0, remaining);
      };
      const buildStartupErrorMessage = (headline: string): string => {
        if (nativeAccount) return openCodeAccountError().message;
        const storageError = openCodeStorageError(`${stderrBuffer}\n${stdoutBuffer}`);
        if (storageError) return storageError;
        const sections = [headline];
        const stderrTrimmed = stderrBuffer.trim();
        if (stderrTrimmed.length > 0) {
          sections.push(`stderr: ${stderrTrimmed}`);
        }
        const stdoutTrimmed = stdoutBuffer.trim();
        if (stdoutTrimmed.length > 0) {
          sections.push(`stdout: ${stdoutTrimmed}`);
        }
        return sections.join("\n");
      };

      {
        let timeout: ReturnType<typeof setTimeout>;
        const failStartup = (error: Error) => {
          if (settled) {
            return;
          }
          settled = true;
          clearTimeout(timeout);
          rejectListening(error);
        };
        timeout = setTimeout(() => {
          if (!started) {
            failStartup(new Error(buildStartupErrorMessage("OpenCode server startup timeout")));
          }
        }, OPENCODE_SERVER_STARTUP_TIMEOUT_MS);

        serverProcess.stdout?.on("data", (data: Buffer) => {
          const output = data.toString();
          server.stdoutBytes += data.length;
          outputTail = appendOutputTail(outputTail, output);
          stdoutBuffer = appendCapped(stdoutBuffer, output);
          const readinessOutput = readinessTail + output;
          readinessTail = readinessOutput.slice(-512);
          if (readinessOutput.includes("listening on") && !settled) {
            server.listening = true;
            started = true;
            settled = true;
            clearTimeout(timeout);
            resolveListening();
            this.recordServerDescendants(managedProcessRecord);
          }
        });

        serverProcess.stderr?.on("data", (data: Buffer) => {
          const output = data.toString();
          server.stderrBytes += data.length;
          outputTail = appendOutputTail(outputTail, output);
          stderrBuffer = appendCapped(stderrBuffer, output);
          this.logger.error(
            nativeAccount
              ? { diagnosticCode: "OPENCODE_ACCOUNT_CONTINUATION_UNAVAILABLE" }
              : { stderr: output.trim() },
            "OpenCode server stderr",
          );
        });

        serverProcess.on("error", (error) => {
          const headline = error instanceof Error ? error.message : String(error);
          failStartup(new Error(buildStartupErrorMessage(headline)));
        });

        serverProcess.on("exit", (code, signal) => {
          this.logger.info(
            { ...generationLogContext(server), code, signal },
            "OpenCode server generation exited",
          );
          resolveProcessExit(
            new OpenCodeServerExitError(
              `OpenCode server exited with code ${code}`,
              nativeAccount ? undefined : openCodeExitAccountDiagnostic(outputTail),
            ),
          );
          this.removeManagedServerRecord(server);
          if (!started) {
            failStartup(
              new Error(buildStartupErrorMessage(`OpenCode server exited with code ${code}`)),
            );
          }
          if (this.currentServer?.process === serverProcess) {
            this.currentServer = null;
          }
          for (const retired of Array.from(this.retiredServers)) {
            if (retired.process === serverProcess) {
              this.retiredServers.delete(retired);
            }
          }
        });
      }

      server.ready = ready.catch(async (error) => {
        // Without this, a provider that never starts is only visible as the event consumer's
        // connection retries; the startup buffers that explain it are discarded.
        this.logger.error(
          { ...generationLogContext(server), err: error },
          "OpenCode server failed to start",
        );
        await this.killServer(server, "startup-failure");
        if (this.currentServer === server) {
          this.currentServer = null;
        }
        this.retiredServers.delete(server);
        throw error;
      });

      return server;
    } catch (error) {
      if (nativeAccount) throw openCodeAccountError();
      throw error;
    }
  }

  async shutdown(): Promise<void> {
    this.clearIdleTimer();
    if (OpenCodeServerManager.instances.get(this.runtimeSettingsKey) === this) {
      OpenCodeServerManager.instances.delete(this.runtimeSettingsKey);
    }
    this.epoch += 1;
    // Startups begun before this point either refuse to spawn or have spawned; collect them.
    const started = await Promise.allSettled(this.pendingStarts);
    const servers = new Set([
      ...(this.currentServer ? [this.currentServer] : []),
      ...Array.from(this.retiredServers),
      ...started.flatMap((result) => (result.status === "fulfilled" ? [result.value] : [])),
    ]);
    for (const server of servers) {
      this.logger.info(generationLogContext(server), "OpenCode server generation stopping");
    }
    await Promise.all([...servers].map((server) => this.killServer(server, "shutdown")));
    await Promise.all(this.idleShutdowns);
    this.currentServer = null;
    this.retiredServers.clear();
  }

  private async cleanupRetiredServers(): Promise<void> {
    const cleanup: Promise<void>[] = [];
    for (const server of Array.from(this.retiredServers)) {
      if (server.refCount === 0) {
        this.retiredServers.delete(server);
        cleanup.push(this.killServer(server, "retired"));
      }
    }
    await Promise.all(cleanup);
  }

  private clearIdleTimer(): void {
    clearTimeout(this.idleTimer);
    this.idleTimer = undefined;
  }

  private async killServer(
    server: OpenCodeServerGeneration,
    reason: NonNullable<OpenCodeServerGeneration["stopReason"]>,
  ): Promise<void> {
    server.stopReason ??= reason;
    await server.events.close();
    if (
      (server.process.exitCode !== null && server.process.exitCode !== undefined) ||
      (server.process.signalCode !== null && server.process.signalCode !== undefined)
    ) {
      return;
    }
    const result = await this.terminateProcess(server.process, {
      gracefulTimeoutMs: OPENCODE_SERVER_GRACEFUL_SHUTDOWN_TIMEOUT_MS,
      forceTimeoutMs: OPENCODE_SERVER_FORCE_SHUTDOWN_TIMEOUT_MS,
      onForceSignal: () => {
        this.logger.warn(
          { timeoutMs: OPENCODE_SERVER_GRACEFUL_SHUTDOWN_TIMEOUT_MS },
          "OpenCode server did not exit after SIGTERM; sending SIGKILL",
        );
      },
    });
    if (result === "kill-timeout") {
      this.logger.warn(
        { timeoutMs: OPENCODE_SERVER_FORCE_SHUTDOWN_TIMEOUT_MS },
        "OpenCode server did not report exit after SIGKILL",
      );
    }
    if (server.managedProcessId) {
      await this.removeManagedProcessId(server.managedProcessId);
      server.managedProcessId = undefined;
      server.managedProcessRecord = undefined;
    } else {
      this.removeManagedServerRecord(server);
    }
  }

  private async recordManagedServerProcess(options: {
    process: ChildProcess;
    command: string;
    args: string[];
    port: number;
  }): Promise<{ id: string } | null> {
    if (!this.managedProcesses) {
      return null;
    }
    const pid = await waitForSpawnedPid(options.process);
    if (pid === null || pid <= 0) {
      return null;
    }

    try {
      return await this.managedProcesses.record({
        owner: { provider: "opencode", kind: "helper-server" },
        pid,
        command: options.command,
        args: options.args,
        metadata: { port: options.port },
      });
    } catch (error) {
      this.logger.warn(
        { err: error, pid, port: options.port },
        "Failed to record OpenCode helper process",
      );
      return null;
    }
  }

  private recordServerDescendants(record: Promise<{ id: string } | null>): void {
    void record
      .then((resolved) =>
        resolved ? this.managedProcesses?.captureDescendants?.(resolved.id) : undefined,
      )
      .catch((err) => this.logger.warn({ err }, "Failed to record OpenCode server processes"));
  }

  private removeManagedProcessRecordWhenResolved(record: Promise<{ id: string } | null>): void {
    void record.then((resolved) => {
      if (resolved) {
        return this.removeManagedProcessId(resolved.id);
      }
      return undefined;
    });
  }

  private removeManagedServerRecord(server: OpenCodeServerGeneration): void {
    const record = server.managedProcessRecord;
    server.managedProcessRecord = undefined;
    if (server.managedProcessId) {
      void this.removeManagedProcessId(server.managedProcessId);
      server.managedProcessId = undefined;
      return;
    }
    if (record) {
      this.removeManagedProcessRecordWhenResolved(record);
    }
  }

  private async removeManagedProcessId(id: string): Promise<void> {
    try {
      await this.managedProcesses?.remove(id);
    } catch (error) {
      this.logger.warn({ err: error, id }, "Failed to remove OpenCode helper process record");
    }
  }
}

function generationLogContext(server: OpenCodeServerGeneration): Record<string, unknown> {
  return {
    pid: server.process.pid,
    port: server.port,
    url: server.url,
    refCount: server.refCount,
    retired: server.retired,
    listening: server.listening,
    stdoutBytes: server.stdoutBytes,
    stderrBytes: server.stderrBytes,
    ...(server.stopReason ? { stopReason: server.stopReason } : {}),
  };
}

async function waitForServerAcquisition<T>(
  operation: Promise<T>,
  signal: AbortSignal | undefined,
): Promise<T> {
  if (!signal) return await operation;
  let handleAbort: (() => void) | undefined;
  const aborted = new Promise<never>((_resolve, reject) => {
    handleAbort = () => reject(signal.reason);
    signal.addEventListener("abort", handleAbort, { once: true });
  });
  try {
    return await Promise.race([operation, aborted]);
  } finally {
    if (handleAbort) signal.removeEventListener("abort", handleAbort);
  }
}

async function resolveOpenCodeBinary(): Promise<string> {
  const found = await findExecutable("opencode");
  if (!found) {
    throw await defaultProviderExecutableError(
      "opencode",
      "OpenCode binary not found. Install OpenCode (https://github.com/opencode-ai/opencode) and ensure it is available in your shell PATH.",
    );
  }

  if (process.platform === "win32" && path.extname(found).toLowerCase() === ".cmd") {
    const target = await resolveOpenCodeShimTarget(found);
    if (target) return target;

    const packageDirectories = [
      path.join(path.dirname(found), "node_modules", "opencode-ai"),
      path.join(path.dirname(found), "..", "opencode-ai"),
    ];
    for (const packageDirectory of packageDirectories) {
      const bundledBinary = path.join(packageDirectory, "bin", "opencode.exe");
      if (await pathExists(bundledBinary)) return bundledBinary;

      // Newer npm releases keep the executable in a platform dependency.
      // Resolve from the CLI package so nested installs and pnpm both work.
      try {
        const require = createRequire(path.join(packageDirectory, "package.json"));
        return require.resolve(`opencode-windows-${process.arch}/bin/opencode.exe`);
      } catch {
        // Try the other npm layout before retaining the original command.
      }
    }

    console.warn(
      "[opencode-server] Found opencode.cmd but could not resolve the real opencode.exe. " +
        "The process may not be properly terminated on exit. Path: %s",
      found,
    );
  }

  return found;
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

function findAvailablePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => {
        if (typeof address === "object" && address) {
          resolve(address.port);
        } else {
          reject(new Error("Failed to allocate port"));
        }
      });
    });
    server.on("error", reject);
  });
}
