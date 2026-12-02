import path from "node:path";
import net from "node:net";
import type { OwnedPipedProcess, ProjectLaunchOptions } from "../../../utils/project-process.js";
import { spawnOwnedPipedProcess } from "../../../utils/project-process.js";
import { runNativeCommand } from "./command.js";
import type { AndroidCommandResult, AndroidTargetLease } from "./android-adapter.js";
import { dismissWearFirstBootOverlays } from "./wear-boot.js";

const MIN_EMULATOR_PORT = 5554;
const MAX_EMULATOR_PORT = 5682;
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_BOOT_TIMEOUT_MS = 180_000;
const DEFAULT_POLL_MS = 500;
const MAX_TIMEOUT_MS = 30 * 60_000;
const MAX_POLL_MS = 10_000;
const DEFAULT_RELEASE_SERIAL_TIMEOUT_MS = 5_000;

export type AndroidTargetErrorCode =
  | "ANDROID_TARGET_INVALID"
  | "ANDROID_TARGET_OCCUPIED"
  | "ANDROID_TARGET_CANCELLED"
  | "ANDROID_TARGET_START_FAILED"
  | "ANDROID_TARGET_CLEANUP_FAILED";

export class AndroidTargetError extends Error {
  constructor(readonly code: AndroidTargetErrorCode) {
    super(code);
    this.name = "AndroidTargetError";
  }
}

export interface AndroidTargetFilesystem {
  realpath(filePath: string): Promise<string | null>;
  readFile(filePath: string, maxBytes: number): Promise<string>;
}

export interface AndroidTargetCommandOptions {
  cwd: string;
  env: NodeJS.ProcessEnv;
  signal: AbortSignal;
  timeoutMs: number;
  maxOutputBytes?: number;
}

export type AndroidTargetRun = (
  executable: string,
  args: readonly string[],
  options: AndroidTargetCommandOptions,
) => Promise<AndroidCommandResult>;

export interface AndroidTargetLeaseOptions {
  sdkRoot: string;
  avdHome: string;
  avdName: string;
  serial: string;
  emulatorPort: number;
  /** Wear OS boots to its tray/setup and charging screens; clear them after boot. */
  wearos?: boolean;
  filesystem: AndroidTargetFilesystem;
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
  bootTimeoutMs?: number;
  pollIntervalMs?: number;
  releaseSerialTimeoutMs?: number;
  run?: AndroidTargetRun;
  /** Optional host port probe. A true result means another process owns the port. */
  portOccupied?: (port: number, signal: AbortSignal) => Promise<boolean>;
  spawn?: typeof spawnOwnedPipedProcess;
  platform?: NodeJS.Platform;
}

function cancelled(_signal: AbortSignal): never {
  throw new AndroidTargetError("ANDROID_TARGET_CANCELLED");
}

function validPath(value: string): boolean {
  return path.isAbsolute(value) && !value.includes("\0");
}

function validate(options: AndroidTargetLeaseOptions): void {
  const platform = options.platform ?? process.platform;
  if (
    !["darwin", "linux", "win32"].includes(platform) ||
    !validPath(options.sdkRoot) ||
    !validPath(options.avdHome) ||
    !/^[A-Za-z0-9][A-Za-z0-9._-]*$/u.test(options.avdName) ||
    options.serial !== `emulator-${options.emulatorPort}` ||
    !Number.isInteger(options.emulatorPort) ||
    options.emulatorPort < MIN_EMULATOR_PORT ||
    options.emulatorPort > MAX_EMULATOR_PORT ||
    options.emulatorPort % 2 !== 0
  )
    throw new AndroidTargetError("ANDROID_TARGET_INVALID");
  for (const value of [
    options.timeoutMs,
    options.bootTimeoutMs,
    options.pollIntervalMs,
    options.releaseSerialTimeoutMs,
  ]) {
    if (
      value !== undefined &&
      (!Number.isSafeInteger(value) || value < 1 || value > MAX_TIMEOUT_MS)
    )
      throw new AndroidTargetError("ANDROID_TARGET_INVALID");
  }
  if (options.pollIntervalMs !== undefined && options.pollIntervalMs > MAX_POLL_MS)
    throw new AndroidTargetError("ANDROID_TARGET_INVALID");
}

function isCancelled(signal: AbortSignal): void {
  if (signal.aborted) cancelled(signal);
}

async function canonicalOwnedHome(
  filesystem: AndroidTargetFilesystem,
  avdHome: string,
): Promise<void> {
  let canonical: string | null;
  try {
    canonical = await filesystem.realpath(avdHome);
  } catch {
    throw new AndroidTargetError("ANDROID_TARGET_INVALID");
  }
  const normalize = (value: string) =>
    process.platform === "win32" ? path.resolve(value).toLowerCase() : path.resolve(value);
  if (!canonical || normalize(canonical) !== normalize(avdHome))
    throw new AndroidTargetError("ANDROID_TARGET_INVALID");
}

async function assertOwnedPath(
  filesystem: AndroidTargetFilesystem,
  home: string,
  candidate: string,
): Promise<void> {
  let canonical: string | null;
  try {
    canonical = await filesystem.realpath(candidate);
  } catch {
    throw new AndroidTargetError("ANDROID_TARGET_INVALID");
  }
  if (!canonical) throw new AndroidTargetError("ANDROID_TARGET_INVALID");
  const normalize = (value: string) =>
    process.platform === "win32" ? path.resolve(value).toLowerCase() : path.resolve(value);
  const root = `${normalize(home)}${path.sep}`;
  const resolved = normalize(canonical);
  if (resolved !== normalize(home) && !resolved.startsWith(root))
    throw new AndroidTargetError("ANDROID_TARGET_INVALID");
}

async function assertIniTarget(
  filesystem: AndroidTargetFilesystem,
  home: string,
  iniPath: string,
  avdDirectory: string,
): Promise<void> {
  let contents: string;
  try {
    contents = await filesystem.readFile(iniPath, 16 * 1024);
  } catch {
    throw new AndroidTargetError("ANDROID_TARGET_INVALID");
  }
  if (Buffer.byteLength(contents, "utf8") > 16 * 1024)
    throw new AndroidTargetError("ANDROID_TARGET_INVALID");
  const targets = [...contents.matchAll(/^path=(.*)$/gmu)].map((match) => match[1]!.trim());
  if (targets.length !== 1 || !path.isAbsolute(targets[0]!))
    throw new AndroidTargetError("ANDROID_TARGET_INVALID");
  const target = targets[0]!;
  const normalize = (value: string) =>
    process.platform === "win32" ? path.resolve(value).toLowerCase() : path.resolve(value);
  if (normalize(target) !== normalize(avdDirectory))
    throw new AndroidTargetError("ANDROID_TARGET_INVALID");
  await assertOwnedPath(filesystem, home, target);
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout>;
    const abort = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      reject(new AndroidTargetError("ANDROID_TARGET_CANCELLED"));
    };
    timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    signal.addEventListener("abort", abort, { once: true });
    timer.unref?.();
    if (signal.aborted) abort();
  });
}

function probePort(port: number, signal: AbortSignal, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new AndroidTargetError("ANDROID_TARGET_CANCELLED"));
      return;
    }
    const socket = net.createConnection({ host: "127.0.0.1", port });
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", abort);
      socket.destroy();
      reject(new AndroidTargetError("ANDROID_TARGET_START_FAILED"));
    }, timeoutMs);
    const finish = (occupied: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      socket.destroy();
      resolve(occupied);
    };
    const abort = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      socket.destroy();
      reject(new AndroidTargetError("ANDROID_TARGET_CANCELLED"));
    };
    socket.once("connect", () => finish(true));
    socket.once("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "ECONNREFUSED") finish(false);
      else {
        settled = true;
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        socket.destroy();
        reject(new AndroidTargetError("ANDROID_TARGET_START_FAILED"));
      }
    });
    signal.addEventListener("abort", abort, { once: true });
  });
}

/** Creates a lease for one explicitly provisioned, Amble-owned emulator target. */
export function createAndroidTargetLease(options: AndroidTargetLeaseOptions): AndroidTargetLease {
  validate(options);
  const config = Object.freeze({
    platform: options.platform ?? process.platform,
    sdkRoot: path.resolve(options.sdkRoot),
    avdHome: path.resolve(options.avdHome),
    avdName: options.avdName,
    serial: options.serial,
    emulatorPort: options.emulatorPort,
    wearos: options.wearos === true,
    filesystem: {
      realpath: options.filesystem.realpath.bind(options.filesystem),
      readFile: options.filesystem.readFile.bind(options.filesystem),
    },
    cwd: options.cwd ?? path.resolve(options.avdHome),
    timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    bootTimeoutMs: options.bootTimeoutMs ?? DEFAULT_BOOT_TIMEOUT_MS,
    pollIntervalMs: options.pollIntervalMs ?? DEFAULT_POLL_MS,
    releaseSerialTimeoutMs: options.releaseSerialTimeoutMs ?? DEFAULT_RELEASE_SERIAL_TIMEOUT_MS,
    env: { ...options.env },
    run: options.run?.bind(options),
    portOccupied: options.portOccupied?.bind(options),
    spawn: options.spawn?.bind(options),
  });
  const {
    platform,
    sdkRoot,
    avdHome,
    avdName,
    serial,
    emulatorPort,
    wearos,
    filesystem,
    cwd,
    timeoutMs,
    bootTimeoutMs,
    pollIntervalMs,
    releaseSerialTimeoutMs,
  } = config;
  const env: NodeJS.ProcessEnv = {
    ...config.env,
    ANDROID_HOME: sdkRoot,
    ANDROID_SDK_ROOT: sdkRoot,
    ANDROID_AVD_HOME: avdHome,
  };
  const executable = (directory: string, name: string): string =>
    path.join(sdkRoot, directory, platform === "win32" ? `${name}.exe` : name);
  const adb = executable("platform-tools", "adb");
  const emulator = executable("emulator", "emulator");
  const run =
    config.run ??
    ((command, args, commandOptions) => runNativeCommand(command, args, commandOptions));
  const spawn = config.spawn ?? spawnOwnedPipedProcess;
  const portOccupied =
    config.portOccupied ?? (async (port, signal) => probePort(port, signal, timeoutMs));
  let processOwner: OwnedPipedProcess | undefined;
  let processDrainCleanup: (() => void) | undefined;
  let acquired = false;
  let acquiring: Promise<void> | undefined;
  let acquireController: AbortController | undefined;
  let releasing: Promise<void> | undefined;

  const command = (args: readonly string[], signal: AbortSignal, deadlineMs = timeoutMs) => {
    isCancelled(signal);
    return run(adb, args, { cwd, env, signal, timeoutMs: deadlineMs, maxOutputBytes: 64 * 1024 });
  };
  const verifyOwnedTarget = async (signal: AbortSignal): Promise<boolean> => {
    isCancelled(signal);
    if (
      !processOwner ||
      (processOwner.exitCode !== null && processOwner.exitCode !== undefined) ||
      (processOwner.signalCode !== null && processOwner.signalCode !== undefined)
    )
      return false;
    let result: AndroidCommandResult;
    try {
      result = await command(["-s", serial, "emu", "avd", "name"], signal);
    } catch {
      if (signal.aborted) cancelled(signal);
      return false;
    }
    isCancelled(signal);
    return result.exitCode === 0 && result.stdout.trim().split(/\r?\n/u)[0]?.trim() === avdName;
  };
  const rejectOccupied = async (signal: AbortSignal): Promise<void> => {
    try {
      const result = await command(["devices"], signal);
      isCancelled(signal);
      if (result.exitCode !== 0) throw new AndroidTargetError("ANDROID_TARGET_START_FAILED");
      if (result.stdout.split(/\r?\n/u).some((line) => line.startsWith(`${serial}\t`)))
        throw new AndroidTargetError("ANDROID_TARGET_OCCUPIED");
      if (
        (await portOccupied(emulatorPort, signal)) ||
        (await portOccupied(emulatorPort + 1, signal))
      )
        throw new AndroidTargetError("ANDROID_TARGET_OCCUPIED");
    } catch (error) {
      if (signal.aborted) cancelled(signal);
      if (error instanceof AndroidTargetError) throw error;
      throw new AndroidTargetError("ANDROID_TARGET_START_FAILED");
    }
  };
  const waitForSerialGone = async (): Promise<boolean> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), releaseSerialTimeoutMs);
    timer.unref?.();
    try {
      while (!controller.signal.aborted) {
        try {
          const result = await command(["devices"], controller.signal);
          if (
            result.exitCode === 0 &&
            !result.stdout.split(/\r?\n/u).some((line) => line.startsWith(`${serial}\t`))
          )
            return true;
        } catch {
          // A stale or unavailable adb daemon is a cleanup failure; retry release later.
        }
        try {
          await delay(Math.min(pollIntervalMs, 250), controller.signal);
        } catch {
          break;
        }
      }
      return false;
    } finally {
      clearTimeout(timer);
    }
  };
  const acquire = async (signal: AbortSignal): Promise<void> => {
    if (acquired || processOwner) throw new AndroidTargetError("ANDROID_TARGET_OCCUPIED");
    await canonicalOwnedHome(filesystem, avdHome);
    const iniPath = path.join(avdHome, `${avdName}.ini`);
    const avdDirectory = path.join(avdHome, `${avdName}.avd`);
    await assertOwnedPath(filesystem, avdHome, iniPath);
    await assertOwnedPath(filesystem, avdHome, avdDirectory);
    await assertOwnedPath(filesystem, avdHome, path.join(avdDirectory, "config.ini"));
    await assertIniTarget(filesystem, avdHome, iniPath, avdDirectory);
    isCancelled(signal);
    await rejectOccupied(signal);
    isCancelled(signal);
    try {
      processOwner = spawn(
        emulator,
        ["-avd", avdName, "-port", String(emulatorPort), "-no-snapshot", "-no-window", "-no-audio"],
        { cwd, env, stdio: "pipe" } as ProjectLaunchOptions,
      );
      const ownedProcess = processOwner;
      const drain = () => undefined;
      ownedProcess.stdout.on("data", drain);
      ownedProcess.stderr.on("data", drain);
      ownedProcess.on("error", drain);
      processDrainCleanup = () => {
        ownedProcess.stdout.off("data", drain);
        ownedProcess.stderr.off("data", drain);
        ownedProcess.off("error", drain);
        processDrainCleanup = undefined;
      };
      const deadline = Date.now() + bootTimeoutMs;
      // A fresh image may take longer than a normal ADB command to register.
      // Registration and boot completion share one bounded startup deadline.
      await command(["-s", serial, "wait-for-device"], signal, bootTimeoutMs);
      while (Date.now() < deadline) {
        isCancelled(signal);
        if (!(await verifyOwnedTarget(signal))) {
          await delay(pollIntervalMs, signal);
          continue;
        }
        const boot = await command(
          ["-s", serial, "shell", "getprop", "sys.boot_completed"],
          signal,
        );
        isCancelled(signal);
        if (boot.exitCode === 0 && boot.stdout.trim() === "1") {
          if (!(await verifyOwnedTarget(signal)))
            throw new AndroidTargetError("ANDROID_TARGET_START_FAILED");
          acquired = true;
          if (wearos)
            await dismissWearFirstBootOverlays(
              (args, stepSignal) => command(["-s", serial, "shell", ...args], stepSignal),
              signal,
            );
          isCancelled(signal);
          return;
        }
        await delay(pollIntervalMs, signal);
      }
      throw new AndroidTargetError("ANDROID_TARGET_START_FAILED");
    } catch (error) {
      try {
        const hadProcess = !!processOwner;
        await processOwner?.stop();
        processDrainCleanup?.();
        processOwner = undefined;
        if (hadProcess) {
          // A canceled startup can register with adb before it becomes fully booted.
          acquired = true;
          if (!(await waitForSerialGone()))
            throw new AndroidTargetError("ANDROID_TARGET_CLEANUP_FAILED");
          acquired = false;
        }
      } catch {
        throw new AndroidTargetError("ANDROID_TARGET_CLEANUP_FAILED");
      }
      if (signal.aborted) throw new AndroidTargetError("ANDROID_TARGET_CANCELLED");
      if (error instanceof AndroidTargetError) throw error;
      throw new AndroidTargetError("ANDROID_TARGET_START_FAILED");
    }
  };
  const release = async (): Promise<void> => {
    if (releasing) return releasing;
    // oxlint-disable-next-line complexity
    releasing = (async () => {
      if (acquiring) {
        acquireController?.abort();
        try {
          await acquiring;
        } catch {
          // The release below still owns cleanup and reports any cleanup failure.
        }
      }
      if (!processOwner && !acquired) return;
      let cleanupError = false;
      try {
        if (acquired && processOwner && !(await verifyOwnedTarget(new AbortController().signal)))
          cleanupError = true;
        else if (acquired && processOwner) {
          const result = await command(["-s", serial, "emu", "kill"], new AbortController().signal);
          if (result.exitCode !== 0) cleanupError = true;
        }
      } catch {
        cleanupError = true;
      }
      let processStopped = !processOwner;
      try {
        await processOwner?.stop();
        processDrainCleanup?.();
        processStopped = true;
      } catch {
        cleanupError = true;
      }
      if (processStopped) {
        processOwner = undefined;
        if (!(await waitForSerialGone())) cleanupError = true;
      }
      if (!cleanupError && processStopped) acquired = false;
      if (cleanupError) throw new AndroidTargetError("ANDROID_TARGET_CLEANUP_FAILED");
    })().finally(() => {
      releasing = undefined;
    });
    return releasing;
  };
  return {
    avdName,
    serial,
    emulatorPort,
    acquire(signal) {
      if (acquiring) return acquiring;
      if (releasing)
        return releasing.then(() => {
          throw new AndroidTargetError("ANDROID_TARGET_OCCUPIED");
        });
      if (signal.aborted) return Promise.reject(new AndroidTargetError("ANDROID_TARGET_CANCELLED"));
      acquireController = new AbortController();
      const onAbort = () => acquireController?.abort();
      signal.addEventListener("abort", onAbort, { once: true });
      acquiring = acquire(acquireController.signal).finally(() => {
        signal.removeEventListener("abort", onAbort);
        acquireController = undefined;
        acquiring = undefined;
      });
      return acquiring;
    },
    verifyOwnedTarget,
    release,
  };
}
