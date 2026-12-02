/** Opt-in native process witness; requires coordinated frozen artifacts and genuine Server seed receipts. */
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile, readdir, realpath, stat, writeFile } from "node:fs/promises";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { WebSocket } from "ws";
import { z } from "zod";
import { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { WebSocketLike } from "@getpaseo/client/internal/daemon-client-transport-types";
import { ManagerSnapshotSchema, type ManagerTask } from "@getpaseo/protocol/manager";
import { ManagerLifecycleResultSchema } from "@getpaseo/protocol/manager-lifecycle";
import {
  readDaemonInstance,
  readLocalCredentialForTarget,
  resolveDaemonInstancePath,
  startDaemonInstance,
  waitForDaemonInstanceExit,
  type DaemonInstance,
} from "@getpaseo/server/daemon-control";
import { desktopDaemonListen } from "@getpaseo/server/desktop-daemon-listen";
import { createQuitLifecycle } from "../../../daemon/quit-lifecycle.js";
import {
  requestManagerLifecycleStop,
  stopManagerDaemonIfIdle,
  type ManagerBackgroundDisposition,
} from "./index.js";

const sha256 = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");
const Digest = z.string().regex(/^[a-f0-9]{64}$/);
const Mode = z.enum(["primary_pipe", "managed_tcp"]);
const PreparedSchema = z
  .object({
    version: z.literal(1),
    id: z.string().uuid(),
    mode: Mode,
    root: z.string(),
    daemonHome: z.string(),
    env: z.record(z.string(), z.string()),
  })
  .strict();
const SeedSchema = z
  .object({
    version: z.literal(1),
    root: z.string(),
    daemonHome: z.string(),
    hostId: z.string().min(1),
    managerId: z.string().min(1),
    taskId: z.string().min(1),
    taskRevision: z.number().int().nonnegative(),
    proposalRevision: z.number().int().nonnegative(),
    proposalDigest: Digest,
  })
  .strict();
const ArtifactsSchema = z
  .object({
    version: z.literal(1),
    repoRoot: z.string(),
    supervisorEntry: z.string(),
    cliEntry: z.string(),
    appVersion: z.string().min(1),
    files: z.record(z.string(), Digest),
  })
  .strict();
const InputSchema = z
  .object({
    version: z.literal(1),
    artifacts: z.string(),
    outputDirectory: z.string(),
    fixtures: z
      .array(z.object({ preparedReceipt: z.string(), seedReceipt: z.string() }).strict())
      .length(2),
  })
  .strict();
type Prepared = z.infer<typeof PreparedSchema>;
type Seed = z.infer<typeof SeedSchema>;
type Artifacts = z.infer<typeof ArtifactsSchema>;

async function json(filename: string): Promise<unknown> {
  return JSON.parse(await readFile(filename, "utf8"));
}
function within(root: string, filename: string): boolean {
  const relative = path.relative(root, filename);
  return (
    !!relative &&
    !relative.startsWith(".." + path.sep) &&
    relative !== ".." &&
    !path.isAbsolute(relative)
  );
}
async function frozen(artifacts: Artifacts): Promise<void> {
  const ownerRoot = path.resolve(__dirname, "../../../../../../..");
  assert.equal(
    await realpath(artifacts.repoRoot),
    await realpath(ownerRoot),
    "Wrong artifact workspace",
  );
  for (const entry of [artifacts.supervisorEntry, artifacts.cliEntry])
    assert(artifacts.files[entry], "Missing frozen entry hash");
  for (const prefix of [
    "app/packages/server/dist/",
    "app/packages/cli/dist/",
    "app/packages/client/dist/",
    "app/packages/protocol/dist/",
  ])
    assert(
      Object.keys(artifacts.files).some((file) => file.startsWith(prefix)),
      "Missing frozen package closure",
    );
  const requireManifest = async (directory: string): Promise<void> => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const filename = path.join(directory, entry.name);
      if (entry.isDirectory()) await requireManifest(filename);
      else if (entry.isFile() && /\.(?:js|mjs|cjs|json|node|wasm|ts)$/.test(entry.name)) {
        const key = path.relative(artifacts.repoRoot, filename).replaceAll("\\", "/");
        assert(artifacts.files[key], "Unrecorded frozen runtime file");
      } else assert(!entry.isSymbolicLink(), "Linked frozen runtime file");
    }
  };
  for (const directory of ["server", "cli", "client", "protocol"])
    await requireManifest(path.join(artifacts.repoRoot, "app", "packages", directory, "dist"));
  for (const [filename, digest] of Object.entries(artifacts.files)) {
    const absolute = path.resolve(artifacts.repoRoot, filename);
    assert(within(artifacts.repoRoot, absolute), "Artifact outside frozen workspace");
    assert.equal(sha256(await readFile(absolute)), digest, "Frozen artifact changed");
  }
}
async function fixture(prepared: Prepared, seed: Seed): Promise<void> {
  assert.equal(
    path.dirname(prepared.root),
    path.resolve(tmpdir()),
    "Fixture outside native temp owner",
  );
  assert(
    path.basename(prepared.root).startsWith("amble-manager-background-"),
    "Unexpected fixture prefix",
  );
  assert.equal(await realpath(prepared.root), prepared.root, "Linked fixture root");
  assert.equal(prepared.daemonHome, path.join(prepared.root, ".amble"));
  assert.equal(await realpath(prepared.daemonHome), prepared.daemonHome, "Linked daemon home");
  assert.equal(seed.root, prepared.root);
  assert.equal(seed.daemonHome, prepared.daemonHome);
  assert.deepEqual(
    await json(path.join(prepared.root, ".manager-native-fixture.json")),
    { version: 1, id: prepared.id, mode: prepared.mode },
    "Unowned fixture marker",
  );
  const permitted = new Set([
    "SystemRoot",
    "WINDIR",
    "ComSpec",
    "PATH",
    "PATHEXT",
    "TEMP",
    "TMP",
    "HOME",
    "USERPROFILE",
    "APPDATA",
    "LOCALAPPDATA",
    "XDG_CONFIG_HOME",
    "XDG_CACHE_HOME",
    "PASEO_HOME",
    "PASEO_LISTEN",
    "PASEO_RELAY_ENABLED",
    "PASEO_SERVICE_PROXY_ENABLED",
    "NODE_ENV",
  ]);
  assert(
    Object.keys(prepared.env).every((key) => permitted.has(key)),
    "Unexpected child environment input",
  );
  assert.equal(prepared.env.HOME, prepared.root);
  assert.equal(prepared.env.USERPROFILE, prepared.root);
  assert.equal(prepared.env.PASEO_HOME, prepared.daemonHome);
  for (const [key, relative] of Object.entries({
    APPDATA: "appdata",
    LOCALAPPDATA: "localappdata",
    XDG_CONFIG_HOME: "config",
    XDG_CACHE_HOME: "cache",
  }))
    assert.equal(
      prepared.env[key],
      path.join(prepared.root, relative),
      "Child profile is not isolated",
    );
  assert.equal(prepared.env.NODE_ENV, "production");
  assert.equal(prepared.env.PASEO_RELAY_ENABLED, "false");
  assert.equal(prepared.env.PASEO_SERVICE_PROXY_ENABLED, "false");
  const config = z
    .object({
      daemon: z.object({
        listen: z.string(),
        relay: z.object({ enabled: z.literal(false) }),
        mcp: z.object({ enabled: z.literal(false), injectIntoAgents: z.literal(false) }),
      }),
      pluginsEnabled: z.literal(false),
      agents: z.object({
        providers: z.record(z.string(), z.object({ enabled: z.literal(false) })),
        metadataGeneration: z.object({ providers: z.array(z.string()).length(0) }),
      }),
    })
    .parse(await json(path.join(prepared.daemonHome, "config.json")));
  for (const provider of ["claude", "codex", "copilot", "opencode", "pi", "omp"])
    assert(config.agents.providers[provider], "Missing disabled provider setting");
  assert.equal(
    config.daemon.listen,
    prepared.mode === "primary_pipe" ? desktopDaemonListen(prepared.daemonHome) : "127.0.0.1:0",
  );
  assert.equal(
    await readDaemonInstance(prepared.daemonHome),
    null,
    "Fixture already has a live daemon",
  );
}
async function current(home: string, captured: DaemonInstance): Promise<DaemonInstance> {
  const actual = await readDaemonInstance(home);
  assert(actual, "Captured native daemon exited");
  for (const key of ["pid", "startedAt", "serverId", "listen"] as const)
    assert.equal(actual[key], captured[key], "Captured native daemon replaced");
  return actual;
}
function ipcPath(listen: string): string | undefined {
  const value =
    listen.startsWith("pipe://") || listen.startsWith("unix://") ? listen.slice(7) : listen;
  return value.startsWith("/") || value.startsWith("\\\\.\\pipe\\") ? value : undefined;
}
async function owner(
  prepared: Prepared,
  seed: Seed,
  captured: DaemonInstance,
  artifacts: Artifacts,
): Promise<DaemonClient> {
  await current(prepared.daemonHome, captured);
  assert(captured.listen, "Native listen missing");
  assert(
    readLocalCredentialForTarget(prepared.daemonHome, captured.listen),
    "Native credential unavailable",
  );
  const socketPath = ipcPath(captured.listen);
  const client = new DaemonClient({
    url: socketPath ? "ws://localhost/ws" : "ws://" + captured.listen + "/ws",
    clientId: randomUUID(),
    clientType: "cli",
    appVersion: artifacts.appVersion,
    reconnect: { enabled: false },
    runtimeMetricsIntervalMs: 0,
    connectTimeoutMs: 10_000,
    localCredential: async () => {
      await current(prepared.daemonHome, captured);
      return readLocalCredentialForTarget(prepared.daemonHome, captured.listen!) ?? undefined;
    },
    webSocketFactory: (url, options) =>
      new WebSocket(url, options?.protocols, {
        headers: options?.headers,
        ...(socketPath ? { createConnection: () => connect({ path: socketPath }) } : {}),
      }) as unknown as WebSocketLike,
  });
  try {
    await client.connect();
    await current(prepared.daemonHome, captured);
    const info = client.getLastServerInfoMessage();
    assert.equal(info?.serverId, seed.hostId, "Native host identity mismatch");
    assert.equal(info?.features?.manager?.version, 1, "Native Manager capability missing");
    assert.equal(
      info?.features?.manager?.coordinatorSupported,
      false,
      "Child provider unexpectedly available",
    );
    for (const permission of ["daemon.manage", "workspace.read", "workspace.write"])
      assert(
        info?.permissions?.some((value) => value === permission),
        "Current native Owner permission missing",
      );
    return client;
  } catch (error) {
    await client.close();
    throw error;
  }
}
async function task(client: DaemonClient, seed: Seed): Promise<ManagerTask> {
  const response = await client.manager(
    { action: "snapshot", managerId: seed.managerId },
    randomUUID(),
  );
  assert(response.ok, response.ok ? "" : response.code);
  const snapshot = ManagerSnapshotSchema.parse(response.snapshot);
  const value = snapshot.tasks.find((entry) => entry.id === seed.taskId);
  assert(value, "Seed task missing from native host");
  assert.equal(value.approved?.proposalDigest, seed.proposalDigest, "Seed approval digest changed");
  assert.equal(
    value.approved?.proposalRevision,
    seed.proposalRevision,
    "Seed approval revision changed",
  );
  assert(value.revision >= seed.taskRevision, "Seed revision regressed");
  assert(
    value.proposal.projects.every((project) => project.hostId === seed.hostId),
    "Seed is not local-only",
  );
  assert(
    value.proposal.steps.every((step) => step.hostId === seed.hostId),
    "Seed producer is not local",
  );
  assert.equal(value.proposal.reviewer.hostId, seed.hostId, "Seed reviewer is not local");
  return value;
}
async function quit(prepared: Prepared, captured: DaemonInstance) {
  let feedback = 0,
    updates = 0,
    closed = 0,
    waitCalls = 0;
  let disposition: ManagerBackgroundDisposition | undefined;
  let resolveExit!: () => void;
  const exited = new Promise<void>((resolve) => {
    resolveExit = resolve;
  });
  const lifecycle = createQuitLifecycle({
    app: {
      exit: (code) => {
        assert.equal(code, 0);
        resolveExit();
      },
    },
    closeTransportSessions: () => {
      closed += 1;
    },
    stopDesktopManagedDaemonIfNeeded: async () => {
      disposition = await stopManagerDaemonIfIdle(captured, "desktop_quit", {
        current: () => readDaemonInstance(prepared.daemonHome),
        newRequestId: randomUUID,
        request: (request, signal) =>
          requestManagerLifecycleStop(
            { home: prepared.daemonHome, listen: captured.listen, desktopManaged: true },
            request,
            signal,
          ),
        waitForExit: () => {
          waitCalls += 1;
          return waitForDaemonInstanceExit(prepared.daemonHome, {
            instance: captured,
            timeoutMs: 15_000,
          });
        },
        onShutdownRequested: () => {
          feedback += 1;
        },
      });
      return disposition;
    },
    installAppUpdateOnQuit: async () => {
      updates += 1;
      return false;
    },
    createUpdateDeadlineSignal: () => AbortSignal.timeout(5000),
    onStopError: () => {
      throw new Error("Native quit owner failed");
    },
    onUpdateError: () => {
      throw new Error("Native update observation failed");
    },
  });
  let prevented = 0;
  lifecycle.handleBeforeQuit({
    preventDefault: () => {
      prevented += 1;
    },
  });
  await Promise.race([
    exited,
    delay(25_000, undefined, { ref: false }).then(() => {
      throw new Error("Native quit deadline");
    }),
  ]);
  assert.equal(prevented, 1);
  assert.equal(closed, 1);
  return { disposition, feedback, updates, waitCalls };
}
async function scenario(prepared: Prepared, seed: Seed, artifacts: Artifacts) {
  await fixture(prepared, seed);
  const startedAt = new Date().toISOString();
  let captured: DaemonInstance | undefined, client: DaemonClient | undefined;
  let checkpoint = "launch";
  try {
    const launched = await startDaemonInstance({
      home: prepared.daemonHome,
      command: process.execPath,
      args: [path.resolve(artifacts.repoRoot, artifacts.supervisorEntry)],
      env: prepared.env,
      mode: "managed",
      desktopManaged: true,
      timeoutMs: 60_000,
      onAcquired: (instance) => {
        captured = instance;
      },
    });
    assert.equal(launched.spawned, true, "Did not launch owned native supervisor");
    captured = launched.instance;
    assert.equal(captured.serverId, seed.hostId);
    assert.equal(captured.desktopManaged, true);
    assert(captured.pid > 1 && captured.pid !== process.pid);
    assert.equal(!!ipcPath(captured.listen!), prepared.mode === "primary_pipe");
    checkpoint = "restored_approved_metadata";
    client = await owner(prepared, seed, captured, artifacts);
    const restored = await task(client, seed);
    assert(
      !["cancelled", "complete", "failed"].includes(restored.state),
      "Approved unfinished task retired",
    );
    await client.close();
    client = undefined;
    checkpoint = "retained_without_clients";
    const retained = await quit(prepared, captured);
    assert.deepEqual(retained, {
      disposition: { kind: "manager_retained", reason: "approved_manager_work" },
      feedback: 0,
      updates: 0,
      waitCalls: 0,
    });
    const lockBefore = await stat(resolveDaemonInstancePath(prepared.daemonHome));
    // Observe actual liveness beyond the existing30-second supervisor heartbeat.
    for (let elapsed = 0; elapsed < 32_000; elapsed += 500) {
      await delay(500);
      await current(prepared.daemonHome, captured);
    }
    assert(
      (await stat(resolveDaemonInstancePath(prepared.daemonHome))).mtimeMs > lockBefore.mtimeMs,
      "Detached supervisor heartbeat did not advance",
    );
    checkpoint = "wrong_instance_denial";
    const wrong = ManagerLifecycleResultSchema.parse(
      await requestManagerLifecycleStop(
        { home: prepared.daemonHome, listen: captured.listen, desktopManaged: true },
        {
          version: 1,
          requestId: randomUUID(),
          purpose: "desktop_quit",
          expectedInstance: {
            hostId: seed.hostId,
            pid: captured.pid + 1,
            startedAt: captured.startedAt,
          },
        },
        AbortSignal.timeout(5000),
      ),
    );
    assert.equal(wrong.kind, "refused");
    if (wrong.kind === "refused") assert.equal(wrong.code, "MANAGER_REVISION_CONFLICT");
    await current(prepared.daemonHome, captured);
    if (prepared.mode === "managed_tcp") {
      checkpoint = "tcp_denial_before_parse";
      const response = await fetch(
        "http://" + captured.listen + "/api/manager-lifecycle/stop-if-idle",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{invalid",
          signal: AbortSignal.timeout(5000),
        },
      );
      assert.equal(response.status, 403);
      assert.deepEqual(await response.json(), { code: "PREVIEW_LOCAL_OWNER_REQUIRED" });
      await current(prepared.daemonHome, captured);
    }
    checkpoint = "current_owner_cancel";
    client = await owner(prepared, seed, captured, artifacts);
    const before = await task(client, seed);
    const result = await client.manager(
      { action: "cancel", taskId: seed.taskId, expectedRevision: before.revision },
      randomUUID(),
    );
    assert(result.ok, result.ok ? "" : result.code);
    const cancelled = await task(client, seed);
    assert.equal(cancelled.state, "cancelled");
    await client.close();
    client = undefined;
    checkpoint = "idle_acknowledgement_and_exit";
    const stopped = await quit(prepared, captured);
    assert.deepEqual(stopped, {
      disposition: { kind: "stopped" },
      feedback: 1,
      updates: 1,
      waitCalls: 1,
    });
    assert.equal(await readDaemonInstance(prepared.daemonHome), null);
    return {
      mode: prepared.mode,
      startedAt,
      finishedAt: new Date().toISOString(),
      result: "pass",
      instance: { hostId: seed.hostId, pid: captured.pid, startedAt: captured.startedAt },
      taskId: seed.taskId,
      restoredState: restored.state,
      cancelledRevision: cancelled.revision,
    };
  } catch (error) {
    const diagnostic =
      error instanceof Error
        ? error.message.match(
            /\b(?:MANAGER_[A-Z_]+|PREVIEW_[A-Z_]+|DAEMON_[A-Z_]+|STOP_NOT_CONFIRMED|ECONNREFUSED|ENOENT)\b/,
          )?.[0]
        : undefined;
    return {
      mode: prepared.mode,
      startedAt,
      finishedAt: new Date().toISOString(),
      result: "fail",
      checkpoint,
      code: diagnostic ?? "MANAGER_NATIVE_PROCESS_CHECK_FAILED",
      instance: captured && {
        hostId: seed.hostId,
        pid: captured.pid,
        startedAt: captured.startedAt,
      },
      daemonStillRunning: captured ? !!(await readDaemonInstance(prepared.daemonHome)) : false,
    };
  } finally {
    await client?.close();
    // Retain the owned fixture/process on failure; no CLI-stop or signal fallback.
  }
}
async function main() {
  assert.equal(process.argv.length, 3, "Provide the coordinated native-process input JSON");
  const input = InputSchema.parse(await json(path.resolve(process.argv[2]!)));
  const artifacts = ArtifactsSchema.parse(await json(input.artifacts));
  const outputOwner = path.join(artifacts.repoRoot, "output", "manager-modes-20261012", "ui");
  assert(within(outputOwner, input.outputDirectory), "Output outside owned evidence directory");
  assert.equal(
    await realpath(input.outputDirectory),
    input.outputDirectory,
    "Linked evidence directory",
  );
  await frozen(artifacts);
  const fixtures = await Promise.all(
    input.fixtures.map(async (entry) => ({
      prepared: PreparedSchema.parse(await json(entry.preparedReceipt)),
      seed: SeedSchema.parse(await json(entry.seedReceipt)),
      preparedHash: sha256(await readFile(entry.preparedReceipt)),
      seedHash: sha256(await readFile(entry.seedReceipt)),
    })),
  );
  assert.deepEqual(
    fixtures.map((entry) => entry.prepared.mode),
    ["primary_pipe", "managed_tcp"],
    "Native case order changed",
  );
  assert.notEqual(
    fixtures[0]!.prepared.root,
    fixtures[1]!.prepared.root,
    "Fixture homes must differ",
  );
  const results: Array<
    Awaited<ReturnType<typeof scenario>> & {
      preparedReceiptSha256: string;
      seedReceiptSha256: string;
    }
  > = [];
  const resultFile = path.join(input.outputDirectory, "native-process-result.json");
  const artifactHash = sha256(await readFile(input.artifacts));
  const record = (status: "pending" | "pass" | "fail") =>
    writeFile(
      resultFile,
      JSON.stringify(
        {
          version: 1,
          status,
          artifactsReceiptSha256: artifactHash,
          results,
          scope:
            "isolated provider-disabled metadata retention; no installed Main/provider/two-computer acceptance",
        },
        null,
        2,
      ),
    );
  for (const entry of fixtures) {
    const result = await scenario(entry.prepared, entry.seed, artifacts);
    results.push({
      ...result,
      preparedReceiptSha256: entry.preparedHash,
      seedReceiptSha256: entry.seedHash,
    });
    await record("pending");
    process.stdout.write(result.mode + ": " + result.result + "\n");
    if (result.result !== "pass") {
      process.exitCode = 1;
      break;
    }
  }
  try {
    await frozen(artifacts);
    assert.equal(sha256(await readFile(input.artifacts)), artifactHash, "Artifact receipt changed");
  } catch (error) {
    await record("fail");
    throw error;
  }
  await record(
    results.length === 2 && results.every((result) => result.result === "pass") ? "pass" : "fail",
  );
}
if (require.main === module)
  void main().catch(() => {
    process.stderr.write("MANAGER_NATIVE_PROCESS_INPUT_OR_ARTIFACT_INVALID\n");
    process.exitCode = 1;
  });
