import crypto from "node:crypto";
import path from "node:path";
import type { IosSimulatorLease, IosSimulatorOwner } from "./ios-adapter.js";
import { runNativeCommand } from "./command.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const MAX_JSON = 256 * 1024;
const MAX_TIMEOUT = 30 * 60_000;

type IosTargetResult = Awaited<ReturnType<IosTargetRun>>;

/**
 * `simctl terminate` exits 3 when the app is not running, which already is the requested
 * state: the app exited by itself, or stopping its console took it down first.
 */
function alreadyTerminated(result: IosTargetResult): boolean {
  // A Simulator that was shut down underneath the preview has no app left to stop.
  return (
    (result.exitCode === 3 && result.stderr.includes("found nothing to terminate")) ||
    result.stderr.includes("current state: Shutdown")
  );
}

export type IosTargetErrorCode =
  | "IOS_TARGET_UNSUPPORTED_HOST"
  | "IOS_TARGET_INVALID"
  | "IOS_TARGET_CANCELED"
  | "IOS_TARGET_COMMAND_FAILED"
  | "IOS_TARGET_CLEANUP_FAILED";

export class IosTargetError extends Error {
  constructor(readonly code: IosTargetErrorCode) {
    super(code);
    this.name = "IosTargetError";
  }
}

export interface IosTargetCommandOptions {
  cwd: string;
  env: NodeJS.ProcessEnv;
  signal: AbortSignal;
  timeoutMs: number;
  maxOutputBytes?: number;
}
export type IosTargetRun = (
  executable: string,
  args: readonly string[],
  options: IosTargetCommandOptions,
) => Promise<{ exitCode: number; stdout: string; stderr: string }>;

export interface IosSystemSimulatorTargetOptions {
  runtime: string;
  deviceType: string;
  cwd: string;
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  timeoutMs?: number;
  bootTimeoutMs?: number;
  run?: IosTargetRun;
  signal?: AbortSignal;
}

export interface IosSystemSimulatorTarget {
  readonly simulatorId: string;
  readonly owner: IosSimulatorOwner;
  verifyOwnedTarget(signal: AbortSignal): Promise<boolean>;
  /** True only when simctl answers that the Simulator was shut down or deleted. */
  isShutDown?(signal: AbortSignal): Promise<boolean>;
  dispose(): Promise<void>;
}

interface DeviceInfo {
  name?: unknown;
  state?: unknown;
  runtime?: unknown;
  isAvailable?: unknown;
}

function canceled(): never {
  throw new IosTargetError("IOS_TARGET_CANCELED");
}
function check(signal: AbortSignal): void {
  if (signal.aborted) canceled();
}
function validText(value: string): boolean {
  return (
    value.length > 0 &&
    value.length <= 256 &&
    [...value].every((char) => char.codePointAt(0)! >= 0x20)
  );
}
function validate(options: IosSystemSimulatorTargetOptions): void {
  const platform = options.platform ?? process.platform;
  if (
    platform !== "darwin" ||
    !path.isAbsolute(options.cwd) ||
    !validText(options.runtime) ||
    !/^com\.apple\.CoreSimulator\.SimRuntime\.[A-Za-z0-9.-]+$/u.test(options.runtime) ||
    !/^com\.apple\.CoreSimulator\.SimDeviceType\.[A-Za-z0-9.-]+$/u.test(options.deviceType)
  )
    throw new IosTargetError("IOS_TARGET_UNSUPPORTED_HOST");
  for (const value of [options.timeoutMs, options.bootTimeoutMs]) {
    if (value !== undefined && (!Number.isSafeInteger(value) || value < 1 || value > MAX_TIMEOUT))
      throw new IosTargetError("IOS_TARGET_INVALID");
  }
}
function parseUuid(stdout: string): string {
  const value = stdout.trim();
  if (!UUID.test(value)) throw new IosTargetError("IOS_TARGET_COMMAND_FAILED");
  return value;
}
function parseDevices(stdout: string): Record<string, DeviceInfo> {
  if (Buffer.byteLength(stdout, "utf8") > MAX_JSON)
    throw new IosTargetError("IOS_TARGET_COMMAND_FAILED");
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    throw new IosTargetError("IOS_TARGET_COMMAND_FAILED");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    throw new IosTargetError("IOS_TARGET_COMMAND_FAILED");
  const devices = (parsed as { devices?: unknown }).devices;
  if (!devices || typeof devices !== "object" || Array.isArray(devices))
    throw new IosTargetError("IOS_TARGET_COMMAND_FAILED");
  const result: Record<string, DeviceInfo> = {};
  for (const [runtime, list] of Object.entries(devices)) {
    if (!Array.isArray(list) || list.length > 512)
      throw new IosTargetError("IOS_TARGET_COMMAND_FAILED");
    for (const entry of list) {
      if (!entry || typeof entry !== "object")
        throw new IosTargetError("IOS_TARGET_COMMAND_FAILED");
      const id = (entry as { udid?: unknown }).udid;
      if (typeof id !== "string" || !UUID.test(id)) continue;
      const key = id.toLowerCase();
      if (result[key]) throw new IosTargetError("IOS_TARGET_COMMAND_FAILED");
      result[key] = { ...(entry as DeviceInfo), runtime };
    }
  }
  return result;
}

export async function createSystemIosSimulatorTarget(
  options: IosSystemSimulatorTargetOptions,
): Promise<IosSystemSimulatorTarget> {
  validate(options);
  const timeoutMs = options.timeoutMs ?? 30_000;
  const bootTimeoutMs = options.bootTimeoutMs ?? 180_000;
  const cwd = options.cwd;
  const runtime = options.runtime;
  const deviceType = options.deviceType;
  const env = Object.freeze({ ...options.env });
  const run = (
    options.run ??
    ((executable, args, commandOptions) => runNativeCommand(executable, args, commandOptions))
  ).bind(null);
  const command = async (
    args: readonly string[],
    signal: AbortSignal,
    timeout = timeoutMs,
    checkAfter = true,
    satisfied?: (result: IosTargetResult) => boolean,
  ) => {
    if (checkAfter) check(signal);
    let result: IosTargetResult;
    try {
      result = await run("xcrun", ["simctl", ...args], {
        cwd,
        env,
        signal,
        timeoutMs: timeout,
        maxOutputBytes: MAX_JSON,
      });
    } catch (error) {
      if (signal.aborted) canceled();
      void error;
      throw new IosTargetError("IOS_TARGET_COMMAND_FAILED");
    }
    if (checkAfter) check(signal);
    if (satisfied?.(result)) return { ...result, exitCode: 0 };
    if (result.exitCode !== 0) throw new IosTargetError("IOS_TARGET_COMMAND_FAILED");
    return result;
  };
  const name = `Amble-${crypto.randomUUID()}`;
  const createSignal = options.signal ?? new AbortController().signal;
  const lifecycle = new AbortController();
  const combined = (signal: AbortSignal): AbortSignal =>
    AbortSignal.any([signal, lifecycle.signal]);
  let simulatorId: string | undefined;
  let cleanup: Promise<void> | undefined;
  const remove = async (): Promise<void> => {
    if (!simulatorId) return;
    const id = simulatorId;
    if (!cleanup) {
      cleanup = command(["delete", id], new AbortController().signal)
        .then(() => undefined)
        .catch(async () => {
          // Something else may have deleted it, which is what was wanted.
          if (await alreadyDeleted(id)) return;
          cleanup = undefined;
          throw new IosTargetError("IOS_TARGET_CLEANUP_FAILED");
        });
    }
    return cleanup;
  };
  const alreadyDeleted = async (id: string): Promise<boolean> => {
    try {
      const listed = await command(["list", "devices", "--json"], new AbortController().signal);
      return !parseDevices(listed.stdout)[id.toLowerCase()];
    } catch {
      return false;
    }
  };
  const reconcile = async (): Promise<void> => {
    try {
      const listed = parseDevices(
        (await command(["list", "devices", "--json"], new AbortController().signal)).stdout,
      );
      const matches = Object.entries(listed).filter(
        ([, device]) => device.name === name && device.runtime === runtime,
      );
      if (matches.length === 1) simulatorId = matches[0]![0];
      else if (matches.length > 1) throw new IosTargetError("IOS_TARGET_CLEANUP_FAILED");
    } catch (error) {
      void error;
      throw new IosTargetError("IOS_TARGET_CLEANUP_FAILED");
    }
  };
  check(createSignal);
  try {
    const created = await command(
      ["create", name, deviceType, runtime],
      createSignal,
      timeoutMs,
      false,
    );
    simulatorId = parseUuid(created.stdout);
    check(createSignal);
  } catch (error) {
    if (!simulatorId) await reconcile();
    if (simulatorId) await remove();
    throw error instanceof IosTargetError ? error : new IosTargetError("IOS_TARGET_COMMAND_FAILED");
  }
  const ownedId = simulatorId;
  const verify = async (signal: AbortSignal): Promise<DeviceInfo> => {
    check(signal);
    const listed = parseDevices(
      (await command(["list", "devices", "available", "--json"], signal)).stdout,
    );
    const device = listed[ownedId.toLowerCase()];
    if (
      !device ||
      device.name !== name ||
      device.runtime !== runtime ||
      device.isAvailable !== true ||
      !["Shutdown", "Booted", "Booting"].includes(String(device.state))
    )
      throw new IosTargetError("IOS_TARGET_INVALID");
    return device;
  };
  let activeLease = false;
  let activeAcquire: Promise<IosSimulatorLease> | undefined;
  let disposed = false;
  const activeOperations = new Set<Promise<unknown>>();
  const acquire = async (
    requested: string,
    acquireOptions: { signal: AbortSignal; timeoutMs: number },
  ): Promise<IosSimulatorLease> => {
    if (disposed || activeLease || activeAcquire) throw new IosTargetError("IOS_TARGET_INVALID");
    if (requested.toLowerCase() !== ownedId.toLowerCase() || !UUID.test(requested))
      throw new IosTargetError("IOS_TARGET_INVALID");
    if (
      !Number.isSafeInteger(acquireOptions.timeoutMs) ||
      acquireOptions.timeoutMs < 1 ||
      acquireOptions.timeoutMs > MAX_TIMEOUT
    )
      throw new IosTargetError("IOS_TARGET_INVALID");
    const acquisition = (async (): Promise<IosSimulatorLease> => {
      try {
        const signal = combined(acquireOptions.signal);
        const device = await verify(signal);
        if (device.state === "Shutdown")
          await command(["boot", ownedId], signal, acquireOptions.timeoutMs);
        await command(
          ["bootstatus", ownedId, "-b"],
          signal,
          Math.min(bootTimeoutMs, acquireOptions.timeoutMs),
        );
      } catch (error) {
        await remove();
        throw error;
      }
      activeLease = true;
      let released: Promise<void> | undefined;
      const release = async (): Promise<void> => {
        activeLease = false;
        disposed = true;
        lifecycle.abort();
        if (!released) {
          released = Promise.allSettled(activeOperations)
            .then(() => command(["shutdown", ownedId], new AbortController().signal))
            .catch(() => undefined)
            .then(() => remove())
            .then(() => undefined)
            .catch(() => {
              released = undefined;
              throw new IosTargetError("IOS_TARGET_CLEANUP_FAILED");
            });
        }
        try {
          await released;
          activeLease = false;
        } catch {
          throw new IosTargetError("IOS_TARGET_CLEANUP_FAILED");
        }
      };
      const operation = async (
        args: readonly string[],
        signal: AbortSignal,
        timeout: number,
        satisfied?: (result: IosTargetResult) => boolean,
      ) => {
        if (!activeLease || disposed) throw new IosTargetError("IOS_TARGET_INVALID");
        if (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > MAX_TIMEOUT)
          throw new IosTargetError("IOS_TARGET_INVALID");
        const operationPromise = (async () => {
          await verify(combined(signal));
          if (!activeLease || disposed) throw new IosTargetError("IOS_TARGET_INVALID");
          return command(args, combined(signal), timeout, true, satisfied);
        })();
        activeOperations.add(operationPromise);
        try {
          return await operationPromise;
        } finally {
          activeOperations.delete(operationPromise);
        }
      };
      const install = (app: string, o: { signal: AbortSignal; timeoutMs: number }) => {
        if (!path.isAbsolute(app) || !app.endsWith(".app"))
          throw new IosTargetError("IOS_TARGET_INVALID");
        return operation(["install", ownedId, app], o.signal, o.timeoutMs);
      };
      const appOperation = (
        verb: "launch" | "terminate",
        bundle: string,
        o: { signal: AbortSignal; timeoutMs: number },
      ) => {
        if (!/^[A-Za-z0-9][A-Za-z0-9.-]*(?:\.[A-Za-z0-9-]+)+$/u.test(bundle))
          throw new IosTargetError("IOS_TARGET_INVALID");
        return operation(
          [verb, ownedId, bundle],
          o.signal,
          o.timeoutMs,
          verb === "terminate" ? alreadyTerminated : undefined,
        );
      };
      return {
        simulatorId: ownedId,
        install,
        launch: (bundle, o) => appOperation("launch", bundle, o),
        terminate: (bundle, o) => appOperation("terminate", bundle, o),
        release,
      };
    })();
    activeAcquire = acquisition;
    try {
      return await acquisition;
    } finally {
      activeAcquire = undefined;
    }
  };
  const dispose = async (): Promise<void> => {
    disposed = true;
    lifecycle.abort();
    if (activeAcquire) await activeAcquire.catch(() => undefined);
    await Promise.allSettled(activeOperations);
    await remove();
  };
  return {
    simulatorId: ownedId,
    owner: { acquire },
    dispose,
    async verifyOwnedTarget(signal) {
      if (disposed || !activeLease || signal.aborted) return false;
      try {
        const device = await verify(AbortSignal.any([signal, lifecycle.signal]));
        return !disposed && activeLease && !signal.aborted && device.state === "Booted";
      } catch {
        return false;
      }
    },
    async isShutDown(signal) {
      if (disposed || !activeLease || signal.aborted) return false;
      try {
        const listed = parseDevices(
          (
            await command(
              ["list", "devices", "available", "--json"],
              AbortSignal.any([signal, lifecycle.signal]),
            )
          ).stdout,
        );
        const state = listed[ownedId.toLowerCase()]?.state;
        return !disposed && (state === undefined || state === "Shutdown");
      } catch {
        // A slow or failed query says nothing about the Simulator.
        return false;
      }
    },
  };
}
