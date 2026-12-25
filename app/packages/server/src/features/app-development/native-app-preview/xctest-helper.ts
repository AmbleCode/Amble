import { randomBytes, timingSafeEqual } from "node:crypto";
import { chmod, mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawnOwnedPipedProcess, type OwnedPipedProcess } from "../../../utils/project-process.js";
import { runNativeCommand } from "./command.js";
import { nativeToolEnvironment } from "./environment.js";
import { createXCTestCapture, createXCTestElements } from "./xctest-capture.js";
import { createXCTestInputBridge, type XCTestInputBridge } from "./xctest-input.js";
import { createXCTestIpcFilesystem } from "./xctest-filesystem.js";
import type {
  IosInputTarget,
  IosTargetInputBridgeFactory,
  PreparedIosInput,
} from "./ios-runtime.js";

const TOKEN = /^[0-9a-f]{64}$/u;
const SIMULATOR = /^[0-9a-f-]{36}$/iu;
const MAX_OUTPUT = 4 * 1024 * 1024;

export interface XCTestPreparedBuild {
  root: string;
  testRunPath: string;
}
export interface XCTestHelperOptions {
  environment: NodeJS.ProcessEnv;
  ipcRoot: string;
  prepare(signal: AbortSignal, family?: "ios" | "watchos"): Promise<XCTestPreparedBuild>;
  platform?: NodeJS.Platform;
  run?: typeof runNativeCommand;
  spawn?: typeof spawnOwnedPipedProcess;
  createFilesystem?: (
    options: Parameters<typeof createXCTestIpcFilesystem>[0] & { token?: string },
  ) => ReturnType<typeof createXCTestIpcFilesystem>;
  createBridge?: typeof createXCTestInputBridge;
  pollMs?: number;
}
interface Resource {
  target: IosInputTarget;
  ipcDirectory: string;
  token: string;
  process: OwnedPipedProcess;
  sequence: number;
  stop(): Promise<void>;
  bridge?: XCTestInputBridge;
  bridgeStarting?: Promise<XCTestInputBridge>;
  /** The viewer session that owns the active bridge, if any. */
  bridgeSession?: unknown;
  /** An XCTest action occupies the helper until it returns. */
  inputPending: boolean;
  signal: AbortSignal;
}

function fail(code: string): Error {
  return new Error(code);
}
function sameTarget(a: IosInputTarget, b: IosInputTarget): boolean {
  return (
    a.simulatorId === b.simulatorId &&
    a.projectRoot === b.projectRoot &&
    a.bundleId === b.bundleId &&
    a.viewport.width === b.viewport.width &&
    a.viewport.height === b.viewport.height
  );
}
async function verifyAuthorizedTarget(input: IosInputTarget, stopped = () => false): Promise<void> {
  const allowed = () => !stopped() && !input.signal.aborted && input.authorize();
  if (!allowed() || !(await input.verifyTarget(input.signal)) || !allowed())
    throw fail("NATIVE_TARGET_DENIED");
}
async function resolvePreparedBuild(build: XCTestPreparedBuild) {
  const root = await realpath(build.root);
  const testRunPath = await realpath(build.testRunPath);
  const relativeRun = path.relative(root, testRunPath);
  if (
    !relativeRun ||
    path.isAbsolute(relativeRun) ||
    relativeRun === ".." ||
    relativeRun.startsWith(`..${path.sep}`) ||
    !testRunPath.endsWith(".xctestrun")
  )
    throw fail("IOS_XCTEST_HELPER_BUILD_INVALID");
  return { root, testRunPath };
}
function configuredRunner(
  contents: string,
  ipcDirectory: string,
  token: string,
  bundleId: string,
): string {
  const data = JSON.parse(contents) as Record<string, unknown>;
  const runner = data?.AmblePreviewTests as Record<string, unknown> | undefined;
  if (
    !runner ||
    typeof runner !== "object" ||
    Array.isArray(runner) ||
    !runner.EnvironmentVariables ||
    typeof runner.EnvironmentVariables !== "object" ||
    Array.isArray(runner.EnvironmentVariables)
  )
    throw fail("IOS_XCTEST_HELPER_BUILD_INVALID");
  runner.EnvironmentVariables = {
    ...runner.EnvironmentVariables,
    AMBLE_PREVIEW_IPC: ipcDirectory,
    AMBLE_PREVIEW_TOKEN: token,
    AMBLE_PREVIEW_BUNDLE: bundleId,
  };
  return JSON.stringify(data);
}
async function waitForReady(
  filesystem: Awaited<ReturnType<typeof createXCTestIpcFilesystem>>,
  token: string,
  signal: AbortSignal,
  isStopped: () => boolean,
  pollMs: number,
): Promise<void> {
  const deadline = Date.now() + 120_000;
  while (!signal.aborted && !isStopped() && Date.now() < deadline) {
    try {
      const value = JSON.parse(await filesystem.read("ready.json", 16 * 1024)) as Record<
        string,
        unknown
      >;
      if (
        typeof value.token === "string" &&
        TOKEN.test(value.token) &&
        timingSafeEqual(Buffer.from(value.token), Buffer.from(token)) &&
        value.ready === true &&
        Number.isSafeInteger(value.width) &&
        Number.isSafeInteger(value.height) &&
        Number(value.width) > 0 &&
        Number(value.width) <= 7680 &&
        Number(value.height) > 0 &&
        Number(value.height) <= 7680
      )
        return;
      throw fail("IOS_XCTEST_READY_INVALID");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT")
        throw fail("IOS_XCTEST_READY_INVALID");
    }
    await new Promise((resolve) =>
      setTimeout(resolve, Math.min(pollMs, Math.max(1, deadline - Date.now()))),
    );
  }
  throw fail(signal.aborted || isStopped() ? "IOS_XCTEST_CANCELLED" : "IOS_XCTEST_START_FAILED");
}

/** Persistent, target-scoped XCTest helper. It never installs tools or exposes a socket. */
export function createXCTestInputBridgeFactory(
  options: XCTestHelperOptions,
): IosTargetInputBridgeFactory {
  options = { ...options };
  const platform = options.platform ?? process.platform;
  const env = nativeToolEnvironment(options.environment);
  const run = options.run ?? runNativeCommand;
  const spawn = options.spawn ?? spawnOwnedPipedProcess;
  const createFilesystem = options.createFilesystem ?? createXCTestIpcFilesystem;
  const createBridge = options.createBridge ?? createXCTestInputBridge;
  const resources = new Map<string, Resource>();
  const preparing = new Set<string>();
  const dispose = async (
    target: Pick<IosInputTarget, "simulatorId" | "projectRoot" | "bundleId">,
  ): Promise<void> => {
    const failures: unknown[] = [];
    const resource = resources.get(target.simulatorId);
    if (!resource || !sameTarget(resource.target, { ...resource.target, ...target })) return;
    for (const owned of [resource]) {
      try {
        await owned.stop();
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length) throw failures[0];
  };
  const createPrepared = async (input: IosInputTarget): Promise<PreparedIosInput> => {
    let resource: Resource | undefined;
    let cleanup: (() => Promise<void>) | undefined;
    let ipcDirectory: string | undefined;
    let temporary: string | undefined;
    try {
      const build = await options.prepare(input.signal, input.platform);
      await verifyAuthorizedTarget(input);
      const { root, testRunPath } = await resolvePreparedBuild(build);
      await mkdir(path.resolve(options.ipcRoot), { recursive: true });
      const ipcBase = await realpath(path.resolve(options.ipcRoot));
      ipcDirectory = await mkdtemp(path.join(ipcBase, "amble-xctest-"));
      await chmod(ipcDirectory, 0o700);
      const token = randomBytes(32).toString("hex");
      if (!TOKEN.test(token)) throw fail("IOS_XCTEST_HELPER_INVALID");
      const command = (executable: string, args: string[], signal: AbortSignal) =>
        run(
          executable,
          args,
          { cwd: root, env, signal, timeoutMs: 30_000, maxOutputBytes: 256 * 1024 },
          spawn,
        );
      const parsed = await command(
        "/usr/bin/plutil",
        ["-convert", "json", "-o", "-", testRunPath],
        input.signal,
      );
      if (parsed.exitCode !== 0) throw fail("IOS_XCTEST_HELPER_BUILD_INVALID");
      const data = configuredRunner(parsed.stdout, ipcDirectory, token, input.bundleId);
      temporary = path.join(
        path.dirname(testRunPath),
        `.amble-${randomBytes(16).toString("hex")}.xctestrun`,
      );
      await writeFile(temporary, data, { flag: "wx", mode: 0o600 });
      const xml = await command("/usr/bin/plutil", ["-convert", "xml1", temporary], input.signal);
      if (xml.exitCode !== 0) throw fail("IOS_XCTEST_HELPER_BUILD_INVALID");
      await verifyAuthorizedTarget(input);
      const child = spawn(
        "xcodebuild",
        [
          "-quiet",
          "test-without-building",
          "-xctestrun",
          temporary,
          "-destination",
          `platform=${input.platform === "watchos" ? "watchOS" : "iOS"} Simulator,id=${input.simulatorId}`,
          "-parallel-testing-enabled",
          "NO",
        ],
        { cwd: root, env },
      );
      if (!ipcDirectory || !temporary) throw fail("IOS_XCTEST_HELPER_INVALID");
      const ownedIpcDirectory = ipcDirectory;
      const ownedTemporary = temporary;
      let output = 0;
      let stopped = false;
      const controller = new AbortController();
      let stopping: Promise<void> | undefined;
      const stop = async () => {
        if (stopping) return stopping;
        stopping = (async () => {
          stopped = true;
          controller.abort();
          try {
            await resource?.bridgeStarting?.catch(() => undefined);
            await resource?.bridge?.stop();
          } finally {
            await child.stop();
            await rm(ownedTemporary, { force: true });
            await rm(ownedIpcDirectory, { recursive: true, force: true });
            if (resources.get(input.simulatorId) === resource) resources.delete(input.simulatorId);
          }
        })().finally(() => {
          input.signal.removeEventListener("abort", onAbort);
          stopping = undefined;
        });
        return stopping;
      };
      cleanup = stop;
      const onAbort = () => {
        void stop().catch(() => {});
      };
      input.signal.addEventListener("abort", onAbort, { once: true });
      child.once("error", onAbort);
      child.once("exit", onAbort);
      child.stdout.on("data", (bytes: Buffer) => {
        output += bytes.byteLength;
        if (output > MAX_OUTPUT) void stop().catch(() => {});
      });
      child.stderr.on("data", (bytes: Buffer) => {
        output += bytes.byteLength;
        if (output > MAX_OUTPUT) void stop().catch(() => {});
      });
      resource = {
        target: { ...input },
        ipcDirectory: ownedIpcDirectory,
        token,
        process: child,
        sequence: 0,
        inputPending: false,
        stop,
        signal: controller.signal,
      };
      resources.set(input.simulatorId, resource);
      const ipcFilesystem = await createFilesystem({
        root: ipcBase,
        directory: ownedIpcDirectory,
        authorize: () => true,
        token,
      });
      await waitForReady(ipcFilesystem, token, input.signal, () => stopped, options.pollMs ?? 100);
      await verifyAuthorizedTarget(input, () => stopped);
      const owned = resource;
      const frames = createXCTestCapture({
        filesystem: ipcFilesystem,
        token,
        signal: controller.signal,
        busy: () => owned.inputPending,
      });
      const elements = createXCTestElements({
        filesystem: ipcFilesystem,
        token,
        signal: controller.signal,
        busy: () => owned.inputPending,
      });
      return { stop, signal: controller.signal, frames, elements };
    } catch (error) {
      if (resource) await resource.stop();
      else if (cleanup) await cleanup();
      else {
        if (temporary) await rm(temporary, { force: true });
        if (ipcDirectory) await rm(ipcDirectory, { recursive: true, force: true });
      }
      throw error;
    }
  };
  const prepare = async (input: IosInputTarget): Promise<PreparedIosInput> => {
    if (
      platform !== "darwin" ||
      !SIMULATOR.test(input.simulatorId) ||
      input.signal.aborted ||
      !input.authorize()
    )
      throw fail("NATIVE_TARGET_DENIED");
    if (
      resources.has(input.simulatorId) ||
      preparing.has(input.simulatorId) ||
      resources.size + preparing.size >= 8
    )
      throw fail("NATIVE_PREVIEW_BUSY");
    preparing.add(input.simulatorId);
    try {
      return await createPrepared(input);
    } finally {
      preparing.delete(input.simulatorId);
    }
  };
  /** A same-app reconnect may need a fresh helper after a revoked viewer killed the old one. */
  const isPrepared = (input: IosInputTarget): boolean => {
    const resource = resources.get(input.simulatorId);
    return (
      !!resource &&
      !resource.signal.aborted &&
      sameTarget(resource.target, { ...resource.target, ...input })
    );
  };
  /** The single IPC directory belongs to one bridge; retire an older viewer's owner first. */
  const retireBridge = async (resource: Resource): Promise<void> => {
    if (!resource.bridge && !resource.bridgeStarting) return;
    const previous = resource.bridge ?? (await resource.bridgeStarting?.catch(() => undefined));
    if (previous) await previous.stop().catch(() => undefined);
    if (resource.bridge === previous) resource.bridge = undefined;
    resource.bridgeSession = undefined;
    resource.inputPending = false;
  };
  return {
    prepare,
    dispose,
    isPrepared,
    async start(input) {
      const resource = resources.get(input.simulatorId);
      if (
        !resource ||
        resource.signal.aborted ||
        !sameTarget(resource.target, input) ||
        !input.authorize() ||
        input.signal.aborted ||
        !(await input.verifyTarget(input.signal))
      )
        throw fail("NATIVE_TARGET_DENIED");
      // A reconnect replaces a previous viewer's bridge; serialize the handoff
      // so the single IPC directory always has one owner.
      await retireBridge(resource);
      const filesystem = await createFilesystem({
        root: options.ipcRoot,
        directory: resource.ipcDirectory,
        authorize: () => true,
        token: resource.token,
      });
      if (resource.bridge || resource.bridgeStarting) throw fail("NATIVE_TARGET_DENIED");
      const bridgePromise = createBridge({
        ipcDirectory: resource.ipcDirectory,
        token: resource.token,
        session: {
          ...input.session,
          signal: AbortSignal.any([input.session.signal, input.signal, resource.signal]),
        },
        filesystem,
        viewport: input.orientedViewport ?? input.viewport,
        currentViewport: input.currentViewport,
        verifyTarget: input.verifyTarget,
        nextSequence: () => ++resource.sequence,
      });
      resource.bridgeStarting = bridgePromise;
      let bridge: XCTestInputBridge;
      try {
        bridge = await bridgePromise;
      } finally {
        resource.bridgeStarting = undefined;
      }
      resource.bridge = bridge;
      resource.bridgeSession = input.session;
      if (
        resource.signal.aborted ||
        input.signal.aborted ||
        !input.authorize() ||
        resources.get(input.simulatorId) !== resource
      ) {
        await bridge.stop();
        if (resource.bridge === bridge) resource.bridge = undefined;
        if (resource.bridgeSession === input.session) resource.bridgeSession = undefined;
        throw fail("NATIVE_TARGET_DENIED");
      }
      return {
        sendInput: async (envelope) => {
          if (resource.bridge !== bridge || resource.inputPending || resource.signal.aborted)
            throw fail("NATIVE_TARGET_DENIED");
          resource.inputPending = true;
          try {
            await bridge.sendInput(envelope);
          } finally {
            resource.inputPending = false;
          }
        },
        stop: async () => {
          // A newer viewer may already own the helper bridge. The old viewer's
          // late disposal must never clear or terminate that replacement.
          if (resource.bridge !== bridge) {
            await bridge.stop().catch(() => undefined);
            return;
          }
          // A running XCTest action cannot be withdrawn by deleting its request file.
          // Terminate that helper and revoke the target lease before admitting new input.
          if (resource.inputPending) {
            await resource.stop();
            return;
          }
          await bridge.stop();
          if (resource.bridge === bridge) resource.bridge = undefined;
          if (resource.bridgeSession === input.session) resource.bridgeSession = undefined;
        },
      };
    },
  };
}
