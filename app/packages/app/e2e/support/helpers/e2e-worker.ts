// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { inspect } from "node:util";
import { randomUUID } from "node:crypto";
import { forkAmbleHomeMetadata, resolvePaseoHomePath } from "./paseo-home-fork";
import { startIsolatedHostDaemon } from "./isolated-host-daemon";
import { removeOwnedTempDirectory } from "./owned-temp";
import { daemonWorkerMode, stripDaemonWorkerMode } from "./compiled-daemon-mode";
import type { GenuineHostEnrollmentHandle } from "./pair-device";

export interface E2EWorker {
  /** Available only for the disposable, unseeded enrollment profile. */
  createHostEnrollment?(): Promise<GenuineHostEnrollmentHandle>;
  deferCleanup(cleanup: () => Promise<void>): void;
  close(): Promise<void>;
}

export interface E2EWorkerOptions {
  genuineEnrollment?: boolean;
  forkProviders?: string[];
  injectPaseoTools?: boolean;
  /** A fresh install has Amble permissions off; specs of its approval cards turn them on. */
  amblePermissions?: boolean;
  daemonConfig?: Record<string, unknown>;
  environment?: Record<string, string>;
  agentMcpRoot?: string;
  usageClockFile?: string;
}

export function createE2EWorkerCleanupError(
  failures: ReadonlyArray<{ phase: string; error: unknown }>,
): AggregateError {
  return new AggregateError(
    failures.map(({ error }) => error),
    `E2E worker cleanup failed:\n${failures
      .map(
        ({ phase, error }, index) => `[${index}] ${phase}: ${inspect(error, { depth: Infinity })}`,
      )
      .join("\n")}`,
  );
}

function resolveOptionalHome(value: string | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  return resolvePaseoHomePath(trimmed === "current" ? "~/.paseo" : trimmed);
}

async function createFakeEditorBin(): Promise<string> {
  const binDir = await mkdtemp(path.join(tmpdir(), "paseo-e2e-editor-bin-"));
  let realGhPath = "";
  try {
    const locator = process.platform === "win32" ? "where.exe" : "which";
    const candidates = execFileSync(locator, ["gh"], { encoding: "utf8" })
      .split(/\r?\n/u)
      .map((candidate) => candidate.trim())
      .filter(Boolean);
    realGhPath =
      candidates.find(
        (candidate) =>
          process.platform !== "win32" || !/\.(?:cmd|bat)$/iu.test(path.extname(candidate)),
      ) ?? "";
  } catch {
    // The local GitHub fixture remains usable without a system gh binary.
  }
  const fakeEditorSource = `#!/usr/bin/env node
const fs = require("fs");
const path = require("path");
const recordPath = process.env.PASEO_E2E_EDITOR_RECORD_PATH;
if (recordPath) {
  fs.appendFileSync(recordPath, JSON.stringify({
    command: path.basename(process.argv[1]),
    args: process.argv.slice(2),
    cwd: process.cwd(),
    at: Date.now()
  }) + "\\n");
}
`;
  for (const editorCommand of ["cursor", "code"]) {
    const editorPath = path.join(binDir, editorCommand);
    await writeFile(editorPath, fakeEditorSource);
    await chmod(editorPath, 0o755);
    if (process.platform === "win32") {
      await writeFile(`${editorPath}.cmd`, `@node "%~dp0${editorCommand}" %*\r\n`);
    }
  }

  const fakeGhPath = path.join(binDir, "gh");
  const fakeGhSource = `#!/usr/bin/env node
const { spawnSync } = require("child_process");
const args = process.argv.slice(2);
const fixtureRemote = "https://github.com/paseo-e2e/local-fixture.git";
const origin = spawnSync("git", ["config", "--get", "remote.origin.url"], {
  encoding: "utf8",
  stdio: ["ignore", "pipe", "ignore"]
}).stdout?.trim();

if (origin === fixtureRemote) {
  const command = args.slice(0, 2).join(" ");
  if (command === "auth status") process.exit(0);
  if (command === "repo view") {
    process.stdout.write(JSON.stringify({ owner: { login: "paseo-e2e" }, name: "local-fixture", parent: null }));
    process.exit(0);
  }
  if (command === "issue list") {
    process.stdout.write("[]");
    process.exit(0);
  }
  if (command === "pr list" || command === "pr view") {
    const isFork = args.includes("2");
    const pr = {
      number: isFork ? 2 : 1,
      title: "Use pasted PR as start ref",
      url: "https://github.com/paseo-e2e/local-fixture/pull/" + (isFork ? 2 : 1),
      state: "OPEN",
      body: null,
      labels: [],
      baseRefName: "main",
      headRefName: isFork ? "pr-branch-2" : "pr-branch-1",
      updatedAt: "2026-01-01T00:00:00Z"
    };
    process.stdout.write(JSON.stringify(command === "pr list" ? [pr] : pr));
    process.exit(0);
  }
  if (command === "api graphql" && args.some((arg) => arg.includes("PullRequestCheckoutTarget"))) {
    const isFork = args.some((arg) => arg === "number=2");
    process.stdout.write(JSON.stringify({
      data: { repository: { pullRequest: {
        number: isFork ? 2 : 1,
        baseRefName: "main",
        headRefName: isFork ? "pr-branch-2" : "pr-branch-1",
        isCrossRepository: isFork,
        headRepositoryOwner: { login: isFork ? "fork-owner" : "paseo-e2e" },
        headRepository: {
          sshUrl: isFork ? "git@github.com:fork-owner/local-fixture.git" : "git@github.com:paseo-e2e/local-fixture.git",
          url: isFork ? "https://github.com/fork-owner/local-fixture" : fixtureRemote
        }
      } } }
    }));
    process.exit(0);
  }
  process.stderr.write("Unsupported local GitHub fixture command: " + args.join(" ") + "\\n");
  process.exit(1);
}

const realGhPath = ${JSON.stringify(realGhPath)};
if (!realGhPath) process.exit(127);
const result = spawnSync(realGhPath, args, { stdio: "inherit" });
process.exit(result.status ?? 1);
`;
  await writeFile(fakeGhPath, fakeGhSource);
  await chmod(fakeGhPath, 0o755);
  if (process.platform === "win32") {
    await writeFile(`${fakeGhPath}.cmd`, '@node "%~dp0gh" %*\r\n');
  }
  return binDir;
}

async function applyMetadataFork(targetHome: string, providerIds: string[]): Promise<void> {
  const sourceHome = resolveOptionalHome(process.env.E2E_FORK_PASEO_HOME_FROM);
  if (!sourceHome) return;
  const result = await forkAmbleHomeMetadata({ sourceHome, targetHome });
  process.env.E2E_FORK_SOURCE_PASEO_HOME = result.sourceHome;
  process.env.E2E_FORK_TARGET_PASEO_HOME = result.targetHome;
  process.env.E2E_FORK_COPIED_FILES = String(result.copiedFiles);
  process.env.E2E_FORK_COPIED_BYTES = String(result.copiedBytes);

  if (providerIds.length === 0) return;

  const sourceConfig = JSON.parse(
    await readFile(path.join(result.sourceHome, "config.json"), "utf8"),
  );
  const sourceProviders = sourceConfig.agents?.providers ?? {};
  const providers = Object.fromEntries(
    providerIds.map((providerId: string) => {
      const provider = sourceProviders[providerId];
      if (!provider) {
        throw new Error(`E2E provider '${providerId}' is not configured in ${result.sourceHome}`);
      }
      return [providerId, provider];
    }),
  );
  await writeFile(
    path.join(targetHome, "config.json"),
    `${JSON.stringify({ version: 1, agents: { providers } }, null, 2)}\n`,
  );
}

export async function startE2EWorker(
  workerIndex: number,
  options: E2EWorkerOptions = {},
): Promise<E2EWorker> {
  if (options.genuineEnrollment) return startGenuineEnrollmentWorker(workerIndex, options);
  const workerMode = daemonWorkerMode(options.environment);
  if (
    workerMode === "compiled" &&
    ((options.forkProviders?.length ?? 0) > 0 ||
      options.injectPaseoTools ||
      process.env.E2E_FORK_PASEO_HOME_FROM)
  )
    throw new Error("E2E_COMPILED_DAEMON_PROFILE_ACTION_DENIED");
  const requestedRoot = resolveOptionalHome(process.env.E2E_PASEO_HOME);
  const paseoHome = requestedRoot
    ? path.join(requestedRoot, `worker-${workerIndex}`)
    : await mkdtemp(path.join(tmpdir(), `paseo-e2e-worker-${workerIndex}-`));
  const preserveHome = Boolean(requestedRoot) || process.env.E2E_KEEP_PASEO_HOME === "1";
  const fakeEditorBin = await createFakeEditorBin();
  const editorRecordPath = path.join(paseoHome, "editor-open-records.jsonl");
  const serverId = `srv_e2e_worker_${workerIndex}`;

  try {
    await applyMetadataFork(paseoHome, options.forkProviders ?? []);
    // Worker-scoped fixture config lets a spec exercise provider discovery without
    // reading the developer's provider state or sharing configuration with other specs.
    if (options.daemonConfig) {
      await writeFile(
        path.join(paseoHome, "config.json"),
        `${JSON.stringify(options.daemonConfig, null, 2)}\n`,
      );
    }
    if (options.injectPaseoTools) {
      await enableAmbleTools(paseoHome);
    }
    if (options.amblePermissions) {
      await writeFile(path.join(paseoHome, "amble-permissions.json"), '{"on":true}');
    }
    const daemon = await startIsolatedHostDaemon(serverId, {
      workerMode,
      agentMcpRoot: options.agentMcpRoot,
      usageClockFile: options.usageClockFile,
      paseoHome,
      preserveHome,
      environment: {
        NODE_ENV: "development",
        PATH: `${fakeEditorBin}${path.delimiter}${process.env.PATH ?? ""}`,
        PASEO_E2E_EDITOR_RECORD_PATH: editorRecordPath,
        ...stripDaemonWorkerMode(options.environment ?? {}),
      },
    });

    process.env.E2E_DAEMON_PORT = String(daemon.port);
    process.env.E2E_SERVER_ID = daemon.serverId;
    process.env.E2E_PASEO_HOME = daemon.paseoHome;
    process.env.E2E_EDITOR_RECORD_PATH = editorRecordPath;
    delete process.env.E2E_RELAY_PORT;
    delete process.env.E2E_RELAY_DAEMON_PUBLIC_KEY;

    console.log(
      `[e2e] Worker ${workerIndex} daemon started on port ${daemon.port}, home: ${daemon.paseoHome}`,
    );
    const deferredCleanups: Array<() => Promise<void>> = [];
    return {
      deferCleanup: (cleanup) => {
        deferredCleanups.push(cleanup);
      },
      close: async () => {
        await daemon.close();
        console.log(`[e2e] Worker ${workerIndex} daemon stopped`);
        const failures: Array<{ phase: string; error: unknown }> = [];
        for (const [index, cleanup] of deferredCleanups.entries()) {
          try {
            await cleanup();
          } catch (error) {
            failures.push({ phase: `deferred cleanup ${index}`, error });
          }
        }
        try {
          await removeOwnedTempDirectory(fakeEditorBin, "paseo-e2e-editor-bin-");
        } catch (error) {
          failures.push({ phase: "fake editor bin", error });
        }
        if (!preserveHome) {
          try {
            await removeOwnedTempDirectory(paseoHome, `paseo-e2e-worker-${workerIndex}-`);
          } catch (error) {
            failures.push({ phase: "worker home", error });
          }
        }
        if (failures.length > 0) throw createE2EWorkerCleanupError(failures);
      },
    };
  } catch (error) {
    await removeOwnedTempDirectory(fakeEditorBin, "paseo-e2e-editor-bin-");
    if (!preserveHome) {
      await removeOwnedTempDirectory(paseoHome, `paseo-e2e-worker-${workerIndex}-`);
    }
    throw error;
  }
}

/**
 * Separate opt-in profile: no user home, provider fork, editor shim or credentials.
 * The production Amble relay runs under local workerd with private persistence.
 */
async function startGenuineEnrollmentWorker(
  workerIndex: number,
  options: E2EWorkerOptions,
): Promise<E2EWorker> {
  if (
    process.env.E2E_PASEO_HOME ||
    process.env.E2E_FORK_PASEO_HOME_FROM ||
    process.env.E2E_KEEP_PASEO_HOME === "1" ||
    options.forkProviders?.length ||
    options.injectPaseoTools ||
    options.daemonConfig
  )
    throw new Error("E2E_GENUINE_ENROLLMENT_PROFILE_CONFLICT");
  // The profile owns daemon identity and authority configuration. Do not silently
  // discard a caller's custom settings or pass ambient secrets to its child.
  if (
    Object.entries(options.environment ?? {}).some(
      ([key, value]) =>
        key !== "E2E_DAEMON_WORKER_MODE" &&
        !(key === "NODE_OPTIONS" && value === "--conditions=source"),
    )
  )
    throw new Error("E2E_GENUINE_ENROLLMENT_ENVIRONMENT_CONFLICT");
  const workerMode = daemonWorkerMode(options.environment);
  const { startLocalAmbleRelay } = await import("./local-amble-relay");
  const { createGenuineHostEnrollment } = await import("./pair-device");
  const relay = await startLocalAmbleRelay();
  let relayPaused = false;
  let network = Promise.resolve();
  const changeNetwork = (action: () => Promise<void>) => {
    const operation = network.then(action, action);
    network = operation.then(
      () => undefined,
      () => undefined,
    );
    return operation;
  };
  const connectivity = {
    disconnect: () =>
      changeNetwork(async () => {
        if (!relayPaused) {
          await relay.stop();
          relayPaused = true;
        }
      }),
    reconnect: () =>
      changeNetwork(async () => {
        if (relayPaused) {
          await relay.start();
          relayPaused = false;
        }
      }),
  };
  let daemon: Awaited<ReturnType<typeof startIsolatedHostDaemon>> | undefined;
  let daemonAttempted = false;
  let owner: Awaited<ReturnType<typeof createGenuineHostEnrollment>> | undefined;
  let paseoHome: string | undefined;
  const prefix = `amble-enroll-${workerIndex}-`;
  try {
    if ([6767, 6768, 6770, 6777].includes(relay.port))
      throw new Error("E2E_GENUINE_ENROLLMENT_RESERVED_PORT");
    paseoHome = await mkdtemp(path.join(tmpdir(), prefix));
    const serverId = `srv_e2e_enrollment_${randomUUID()}`;
    await writeFile(
      path.join(paseoHome, "config.json"),
      JSON.stringify({
        version: 1,
        pluginsEnabled: false,
        daemon: {
          mcp: { enabled: false, injectIntoAgents: false },
          browserTools: { enabled: false },
        },
        agents: {
          providers: Object.fromEntries(
            ["claude", "codex", "copilot", "opencode", "pi", "omp"].map((id) => [
              id,
              { enabled: false },
            ]),
          ),
          metadataGeneration: { providers: [] },
        },
        features: { dictation: { enabled: false }, voiceMode: { enabled: false } },
      }),
    );
    const environment: Record<string, string | undefined> = Object.fromEntries(
      Object.keys(process.env).map((key) => [key, undefined]),
    );
    // Retain only executable/toolchain and OS temporary-directory discovery.
    for (const key of [
      "PATH",
      "Path",
      "SystemRoot",
      "WINDIR",
      "COMSPEC",
      "PATHEXT",
      "TMP",
      "TEMP",
      "TMPDIR",
    ])
      if (process.env[key] !== undefined) environment[key] = process.env[key];
    Object.assign(environment, {
      HOME: paseoHome,
      USERPROFILE: paseoHome,
      XDG_CONFIG_HOME: path.join(paseoHome, "config"),
      XDG_DATA_HOME: path.join(paseoHome, "data"),
      XDG_CACHE_HOME: path.join(paseoHome, "cache"),
      E2E_METRO_PORT: process.env.E2E_METRO_PORT,
      NODE_OPTIONS: workerMode === "source" ? "--conditions=source" : undefined,
      LYRE_NODE_INSPECT: "0",
      PASEO_NODE_INSPECT: "0",
      LYRE_DESKTOP_MANAGED: "1",
      PASEO_DESKTOP_MANAGED: "1",
      // IsolatedHostDaemon's default PASEO_RELAY_ENABLED=0 stays unchanged for
      // ordinary callers. The real Amble-prefixed owner setting takes precedence.
      LYRE_RELAY_ENABLED: "1",
      LYRE_RELAY_ENDPOINT: relay.endpoint,
      LYRE_RELAY_PUBLIC_ENDPOINT: relay.endpoint,
      LYRE_RELAY_USE_TLS: "0",
      LYRE_RELAY_PUBLIC_USE_TLS: "0",
    });
    daemonAttempted = true;
    daemon = await startIsolatedHostDaemon(serverId, {
      workerMode,
      paseoHome,
      preserveHome: true,
      environment,
    });
    owner = await createGenuineHostEnrollment(daemon, relay.endpoint, connectivity);
    const values = {
      E2E_DAEMON_PORT: String(daemon.port),
      E2E_SERVER_ID: daemon.serverId,
      E2E_PASEO_HOME: daemon.paseoHome,
      E2E_RELAY_PORT: String(relay.port),
    };
    const previous = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
    Object.assign(process.env, values);
    const deferredCleanups: Array<() => Promise<void>> = [];
    const capturedDaemon = daemon;
    const capturedOwner = owner;
    const capturedHome = paseoHome;
    let closing: Promise<void> | undefined;
    const owners = [capturedOwner];
    let firstOwner: GenuineHostEnrollmentHandle | undefined = capturedOwner;
    return {
      async createHostEnrollment() {
        if (closing) throw new Error("E2E_ENROLLMENT_DISPOSED");
        const next =
          firstOwner ??
          (await createGenuineHostEnrollment(capturedDaemon, relay.endpoint, connectivity));
        if (!firstOwner) owners.push(next);
        firstOwner = undefined;
        if (closing) {
          await next.close();
          throw new Error("E2E_ENROLLMENT_DISPOSED");
        }
        return next;
      },
      deferCleanup(cleanup) {
        if (closing) throw new Error("E2E_ENROLLMENT_DISPOSED");
        deferredCleanups.push(cleanup);
      },
      close() {
        closing ??= (async () => {
          const failures: Array<{ phase: string; error: unknown }> = [];
          const attempt = async (phase: string, action: () => Promise<void>) => {
            try {
              await action();
              return true;
            } catch (error) {
              failures.push({ phase, error });
              return false;
            }
          };
          for (const [index, handle] of owners.entries())
            await attempt(`enrollment revocation ${index}`, () => handle.close());
          const stopped = await attempt("disposable daemon", () => capturedDaemon.close());
          await attempt("disposable relay", () => relay.close());
          // Never remove a home/repository that a failed daemon shutdown may own.
          if (stopped) {
            for (const [index, cleanup] of deferredCleanups.entries())
              await attempt(`deferred cleanup ${index}`, cleanup);
            await attempt("disposable home", () => removeOwnedTempDirectory(capturedHome, prefix));
          }
          for (const [key, value] of Object.entries(values)) {
            if (process.env[key] !== value) continue;
            if (previous[key] === undefined) delete process.env[key];
            else process.env[key] = previous[key];
          }
          if (failures.length) throw createE2EWorkerCleanupError(failures);
        })();
        return closing;
      },
    };
  } catch (error) {
    const failures: Array<{ phase: string; error: unknown }> = [
      { phase: "enrollment startup", error },
    ];
    // If the startup owner could not return a daemon handle, preserve its home:
    // it may be needed to recover a partial shutdown failure.
    let stopped = !daemonAttempted;
    if (daemon) {
      try {
        await daemon.close();
        stopped = true;
      } catch (cleanupError) {
        failures.push({ phase: "disposable daemon", error: cleanupError });
      }
    }
    try {
      await relay.close();
    } catch (cleanupError) {
      failures.push({ phase: "disposable relay", error: cleanupError });
    }
    if (paseoHome && stopped) {
      try {
        await removeOwnedTempDirectory(paseoHome, prefix);
      } catch (cleanupError) {
        failures.push({ phase: "disposable home", error: cleanupError });
      }
    }
    throw createE2EWorkerCleanupError(failures);
  }
}

async function enableAmbleTools(paseoHome: string): Promise<void> {
  const configPath = path.join(paseoHome, "config.json");
  const existing = existsSync(configPath)
    ? JSON.parse(await readFile(configPath, "utf8"))
    : { version: 1 };
  await writeFile(
    configPath,
    `${JSON.stringify(
      {
        ...existing,
        daemon: {
          ...existing.daemon,
          mcp: {
            ...existing.daemon?.mcp,
            enabled: true,
            injectIntoAgents: true,
          },
        },
      },
      null,
      2,
    )}\n`,
  );
}
