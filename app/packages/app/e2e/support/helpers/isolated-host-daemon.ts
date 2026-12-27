// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { promisify } from "node:util";
import { once } from "node:events";
import {
  spawn,
  execFile,
  execFileSync,
  type ChildProcess,
  type SpawnOptions,
} from "node:child_process";
import { existsSync } from "node:fs";
import {
  ownerRequest,
  readOwnerEndpointFromHome,
} from "../../../../server/src/server/test-utils/owner-request";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "@playwright/test";
import { WebSocket } from "ws";
import { withDisabledE2ESpeechEnv } from "./speech-env";
import { killProcessTree, spawnTsx } from "./spawn-node";
import {
  daemonWorkerMode,
  stripDaemonWorkerMode,
  localSupervisorArguments,
  assertCompiledDaemonPrerequisites,
  type E2EDaemonWorkerMode,
  type E2EEnvironment,
} from "./compiled-daemon-mode";

const execFileAsync = promisify(execFile);

function withoutSourceCondition(
  ...environments: Array<E2EEnvironment | undefined>
): string | undefined {
  const merged = Object.assign({}, ...environments) as E2EEnvironment;
  const remaining = (merged.NODE_OPTIONS ?? "")
    .split(/\s+/)
    .filter((option) => option.length > 0 && option !== "--conditions=source");
  return remaining.length > 0 ? remaining.join(" ") : undefined;
}

export interface IsolatedHostDaemon {
  serverId: string;
  port: number;
  paseoHome: string;
  getPid(): number | undefined;
  restart(): Promise<void>;
  /** Takes the computer offline and keeps its home, so `start` brings the same one back. */
  stop(): Promise<void>;
  start(): Promise<void>;
  close(): Promise<void>;
}

export interface IsolatedHostDaemonOptions {
  /** Written to the daemon's config.json; `mutableRelay` adds `daemon.relay` to it. */
  config?: { daemon?: Record<string, unknown>; [key: string]: unknown };
  /** "compiled" runs the built daemon; "source" (default) runs the TypeScript supervisor. */
  workerMode?: E2EDaemonWorkerMode;
  environment?: E2EEnvironment;
  mutableRelay?: {
    enabled: boolean;
    endpoint?: string;
  };
  paseoHome?: string;
  preserveHome?: boolean;
  publishedVersion?: string;
  /**
   * Runs the daemon from `test-daemon.mts` with this root for agent MCP capabilities, so a
   * spec can call the MCP endpoint as an agent. Without a supervisor: no restart from inside it.
   */
  agentMcpRoot?: string;
  /** Also `test-daemon.mts`: the usage cache's clock runs ahead by what this file holds. */
  usageClockFile?: string;
}

async function getAvailablePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close(() => reject(new Error("Failed to acquire an isolated daemon port")));
        return;
      }
      server.close(() => resolve(address.port));
    });
  });
}

export async function getAvailableHostDaemonPort(): Promise<number> {
  const primaryPort = Number(process.env.E2E_DAEMON_PORT ?? 0);
  let port = await getAvailablePort();
  while (port === 6767 || port === 6768 || port === 6777 || port === primaryPort)
    port = await getAvailablePort();
  return port;
}

/**
 * Resolves once this daemon answers on its port. An open TCP port is not
 * enough: the port is released before the daemon binds it, and whatever takes
 * it in between also accepts connections while the daemon exits with
 * EADDRINUSE. Only the daemon's own status reports its server id. Published
 * daemons can serve status before they accept WebSocket upgrades.
 */
async function waitForServer(
  port: number,
  child: ChildProcess,
  identity: { serverId: string; paseoHome: string },
  published: boolean,
): Promise<void> {
  const deadline = Date.now() + 90_000;
  let lastError: unknown = null;

  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(
        `Isolated host daemon exited before listening (code ${String(child.exitCode)}, signal ${String(child.signalCode)})`,
      );
    }
    try {
      // Published fixtures predate owner IPC and expose passwordless TCP.
      let request: RequestInit = {};
      if (!published) {
        const endpoint = readOwnerEndpointFromHome(identity.paseoHome);
        if (!endpoint) {
          throw new Error("Waiting for ownerEndpoint in the pid file");
        }
        request = ownerRequest(endpoint);
      }
      const serverId = await readServerId(port, request);
      if (serverId === identity.serverId) {
        if (published) await checkWebSocketUpgrade(port);
        return;
      }
      lastError = new Error(`Port ${port} is served by ${serverId}, not ${identity.serverId}`);
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  throw new Error(
    `Isolated host daemon did not listen on ${port}: ${
      lastError instanceof Error ? lastError.message : String(lastError)
    }`,
  );
}

async function checkWebSocketUpgrade(port: number): Promise<void> {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`, { handshakeTimeout: 1_000 });
  await once(socket, "open");
  socket.close();
}

async function readServerId(port: number, request: RequestInit): Promise<string> {
  const response = await fetch(`http://127.0.0.1:${port}/api/status`, {
    ...request,
    signal: AbortSignal.timeout(1_000),
  });
  if (!response.ok) throw new Error(`Status request to port ${port} returned ${response.status}`);
  const status = (await response.json()) as { serverId?: unknown };
  return String(status.serverId);
}

function withMutableRelay(
  config: NonNullable<IsolatedHostDaemonOptions["config"]>,
  relay: NonNullable<IsolatedHostDaemonOptions["mutableRelay"]>,
): NonNullable<IsolatedHostDaemonOptions["config"]> {
  const endpoint =
    relay.endpoint ??
    (process.env.E2E_RELAY_PORT ? `127.0.0.1:${process.env.E2E_RELAY_PORT}` : "127.0.0.1:9");
  return {
    ...config,
    daemon: {
      ...config.daemon,
      relay: {
        enabled: relay.enabled,
        endpoint,
        publicEndpoint: endpoint,
        useTls: false,
        publicUseTls: false,
      },
    },
  };
}

export async function startIsolatedHostDaemon(
  serverId: string,
  options: IsolatedHostDaemonOptions = {},
): Promise<IsolatedHostDaemon> {
  const workerMode = daemonWorkerMode({ E2E_DAEMON_WORKER_MODE: options.workerMode });
  if (workerMode === "compiled" && options.publishedVersion)
    throw new Error("E2E_COMPILED_DAEMON_PUBLISHED_PACKAGE_DENIED");
  let port = await getAvailableHostDaemonPort();

  const metroPort = process.env.E2E_METRO_PORT;
  if (!metroPort) throw new Error("E2E_METRO_PORT is required to start an isolated host daemon");

  const paseoHome =
    options.paseoHome ?? (await mkdtemp(path.join(tmpdir(), "paseo-e2e-secondary-host-")));
  let publishedPackageRoot: string | null = null;
  if (options.publishedVersion) {
    publishedPackageRoot = await mkdtemp(path.join(tmpdir(), "paseo-e2e-published-server-"));
    await writeFile(
      path.join(publishedPackageRoot, "package.json"),
      `${JSON.stringify({ private: true })}\n`,
    );
    try {
      const npmCli = process.env.npm_execpath;
      if (!npmCli || path.basename(npmCli).toLowerCase() !== "npm-cli.js") {
        throw new Error(
          "Published-version E2E requires npm_execpath from npm. Start it through `npm run test:e2e`.",
        );
      }
      const installStartedAt = Date.now();
      execFileSync(
        process.execPath,
        [
          npmCli,
          "install",
          "--no-audit",
          "--no-fund",
          "--no-package-lock",
          `@getpaseo/server@${options.publishedVersion}`,
        ],
        { cwd: publishedPackageRoot, stdio: "ignore" },
      );
      // The registry download is setup, not behaviour under test: on a loaded runner it can take
      // most of a 60 s test budget. Give the test back the time the install took.
      const testInfo = test.info();
      testInfo.setTimeout(testInfo.timeout + (Date.now() - installStartedAt));
    } catch (error) {
      if (!options.preserveHome) {
        await rm(paseoHome, { recursive: true, force: true });
      }
      await rm(publishedPackageRoot, { recursive: true, force: true });
      throw error;
    }
  }
  const config = options.mutableRelay
    ? withMutableRelay(options.config ?? {}, options.mutableRelay)
    : options.config;
  if (config) {
    await writeFile(
      path.join(paseoHome, "config.json"),
      `${JSON.stringify({ version: 1, ...config })}\n`,
    );
  }
  const serverDir = publishedPackageRoot
    ? path.join(publishedPackageRoot, "node_modules", "@getpaseo", "server")
    : path.resolve(__dirname, "../../../../server");
  const testDaemon = Boolean(options.agentMcpRoot || options.usageClockFile);
  let child: ChildProcess | null = null;
  const stopDaemon = async (): Promise<void> => {
    // Without a supervisor there is no pid lock for the CLI to read.
    if (testDaemon) return killProcessTree(child);
    // The CLI owns graceful shutdown, forced cleanup and detached terminal
    // reaping. Keep its ESM graph out of Playwright's transforming loader.
    await execFileAsync(
      process.execPath,
      [
        path.resolve(__dirname, "../../../../cli/dist/index.js"),
        "daemon",
        "stop",
        "--home",
        paseoHome,
        "--force",
      ],
      {
        timeout: 30_000,
        // A forced stop waits out the chat drain before it kills, which outlasts this cleanup
        // deadline when the supervisor is frozen. These hosts have no chat turns to drain.
        env: {
          ...process.env,
          AMBLE_CHAT_DRAIN_TIMEOUT_SECONDS: "0",
          AMBLE_CHAT_DRAIN_GRACE_SECONDS: "0",
        },
      },
    );
    await killProcessTree(child);
  };
  const spawnDaemon = async (): Promise<ChildProcess> => {
    if (workerMode === "compiled") await assertCompiledDaemonPrerequisites(serverDir);
    const builtSupervisor = path.join(serverDir, "dist/scripts/supervisor-entrypoint.js");
    const useBuiltSupervisor = Boolean(
      publishedPackageRoot || (process.env.CI && existsSync(builtSupervisor)),
    );
    const spawnOptions: SpawnOptions = {
      cwd: serverDir,
      env: withDisabledE2ESpeechEnv(
        {
          ...stripDaemonWorkerMode({
            ...process.env,
            ...options.environment,
            // Both names: the daemon prefers AMBLE_HOME, and an inherited value would
            // otherwise send the isolated daemon at the developer's own home.
            AMBLE_HOME: paseoHome,
            PASEO_HOME: paseoHome,
            PASEO_SERVER_ID: serverId,
            LYRE_LISTEN: `127.0.0.1:${port}`,
            PASEO_LISTEN: `127.0.0.1:${port}`,
            PASEO_CORS_ORIGINS: `http://localhost:${metroPort}`,
            PASEO_RELAY_ENABLED: options.mutableRelay ? undefined : "0",
            PASEO_NODE_ENV: "development",
            ...(options.agentMcpRoot ? { E2E_AGENT_MCP_ROOT: options.agentMcpRoot } : {}),
            ...(options.usageClockFile ? { E2E_USAGE_CLOCK_FILE: options.usageClockFile } : {}),
          }),
          NODE_ENV: "development",
          // The built supervisor runs emitted JavaScript, so it must resolve the workspace
          // packages to their emitted entry points. The source condition would send plain Node
          // into TypeScript sources whose ".js" specifiers only a TypeScript loader can map.
          ...(useBuiltSupervisor
            ? { NODE_OPTIONS: withoutSourceCondition(process.env, options.environment) }
            : {}),
        },
        options.environment,
      ),
      stdio: ["ignore", "ignore", "pipe"],
      detached: false,
    };
    const spawnSupervisor = () =>
      useBuiltSupervisor
        ? spawn(process.execPath, ["dist/scripts/supervisor-entrypoint.js"], spawnOptions)
        : spawnTsx(
            "scripts/supervisor-entrypoint.ts",
            localSupervisorArguments(workerMode),
            spawnOptions,
          );
    const spawned = testDaemon
      ? spawnTsx(path.resolve(__dirname, "test-daemon.mts"), [], spawnOptions)
      : spawnSupervisor();

    child = spawned;
    let stderr = "";
    spawned.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
      stderr = stderr.split("\n").slice(-40).join("\n");
    });

    try {
      await waitForServer(port, spawned, { serverId, paseoHome }, Boolean(publishedPackageRoot));
      return spawned;
    } catch (error) {
      throw new Error(
        `${error instanceof Error ? error.message : String(error)}\nDaemon stderr:\n${stderr}`,
        { cause: error },
      );
    }
  };

  // The reserved port is released before the daemon binds it, so another
  // process can take it in between. Only the first start picks a new port:
  // restart() keeps the endpoint the app already knows.
  const startOnFreePort = async (): Promise<void> => {
    for (let attempt = 1; ; attempt += 1) {
      try {
        await spawnDaemon();
        return;
      } catch (error) {
        const lostPort = error instanceof Error && error.message.includes("EADDRINUSE");
        if (!lostPort || attempt === 3) throw error;
        await stopDaemon();
        port = await getAvailableHostDaemonPort();
      }
    }
  };

  try {
    await startOnFreePort();
  } catch (error) {
    await stopDaemon();
    if (!options.preserveHome) {
      await rm(paseoHome, { recursive: true, force: true });
    }
    if (publishedPackageRoot) {
      await rm(publishedPackageRoot, { recursive: true, force: true });
    }
    throw error;
  }
  let closed = false;

  return {
    serverId,
    port,
    paseoHome,
    getPid: () => child?.pid,
    restart: async () => {
      if (closed) throw new Error(`Cannot restart closed isolated daemon ${serverId}`);
      await stopDaemon();
      await spawnDaemon();
    },
    stop: async () => {
      await stopDaemon();
    },
    start: async () => {
      if (closed) throw new Error(`Cannot start closed isolated daemon ${serverId}`);
      await spawnDaemon();
    },
    close: async () => {
      if (closed) return;
      await stopDaemon();
      if (!options.preserveHome) {
        await rm(paseoHome, { recursive: true, force: true });
      }
      if (publishedPackageRoot) {
        await rm(publishedPackageRoot, { recursive: true, force: true });
      }
      closed = true;
    },
  };
}
