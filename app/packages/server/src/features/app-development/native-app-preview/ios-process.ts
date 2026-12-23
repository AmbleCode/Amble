import path from "node:path";
import type { IosPreviewProcess, IosPreviewProcessOwner } from "./ios-adapter.js";
import { runNativeCommand, type NativeCommandOptions } from "./command.js";
import type { NativeCommandResult } from "./types.js";
import type { NativeLaunchObservations } from "./workspace-host.js";

const MAX_OUTPUT = 256 * 1024;
const MAX_TIMEOUT = 30 * 60_000;
export type IosProcessErrorCode =
  | "IOS_PROCESS_UNSUPPORTED_HOST"
  | "IOS_PROCESS_INVALID"
  | "IOS_PROCESS_FAILED"
  | "IOS_PROCESS_CANCELED"
  | "IOS_PROCESS_TIMEOUT"
  | "IOS_PROCESS_CLEANUP_FAILED";
export class IosProcessError extends Error {
  constructor(readonly code: IosProcessErrorCode) {
    super(code);
    this.name = "IosProcessError";
  }
}
export interface IosProcessOwnerOptions {
  observations?: NativeLaunchObservations;
  onBuildOutput?: NativeCommandOptions["onOutput"];
  cwd: string;
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  run?: typeof runNativeCommand;
}

function timeoutValid(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 1 && value <= MAX_TIMEOUT;
}
function mapError(error: unknown): IosProcessError {
  const code = (error as { code?: string })?.code;
  if (code === "NATIVE_COMMAND_CANCELLED") return new IosProcessError("IOS_PROCESS_CANCELED");
  if (code === "NATIVE_COMMAND_TIMEOUT") return new IosProcessError("IOS_PROCESS_TIMEOUT");
  if (code === "NATIVE_COMMAND_CLEANUP_FAILED")
    return new IosProcessError("IOS_PROCESS_CLEANUP_FAILED");
  return new IosProcessError("IOS_PROCESS_FAILED");
}

/** The one other read the adapter makes: the built Watch app's WKWatchOnly declaration. */
function isWatchOnlyCheck(executable: string, args: readonly string[]): boolean {
  const [verb, key, format, output, destination, plist, ...rest] = args;
  return (
    executable === "plutil" &&
    [verb, key, format, output, destination].join(" ") === "-extract WKWatchOnly raw -o -" &&
    plist !== undefined &&
    plist.endsWith(".app/Info.plist") &&
    rest.length === 0
  );
}

export function createSystemIosPreviewProcessOwner(
  options: IosProcessOwnerOptions,
): IosPreviewProcessOwner {
  if ((options.platform ?? process.platform) !== "darwin" || !path.isAbsolute(options.cwd))
    throw new IosProcessError("IOS_PROCESS_UNSUPPORTED_HOST");
  const factoryCwd = options.cwd;
  const factoryEnv = Object.freeze({ ...options.env });
  const execute = options.run ?? runNativeCommand;
  return {
    async start(executable, inputArgs, launchOptions): Promise<IosPreviewProcess> {
      if (
        executable !== "xcodebuild" ||
        inputArgs.length > 128 ||
        inputArgs.some((arg) => arg.length > 4096 || arg.includes("\0"))
      )
        throw new IosProcessError("IOS_PROCESS_INVALID");
      const args = Object.freeze([...inputArgs]);
      const cwd = launchOptions.cwd || factoryCwd;
      const env = Object.freeze({ ...factoryEnv, ...launchOptions.env });
      let closed = false;
      let waitPromise: Promise<NativeCommandResult> | undefined;
      let controller: AbortController | undefined;
      const process: IosPreviewProcess = {
        wait(waitOptions) {
          if (waitPromise) return waitPromise;
          if (closed || !timeoutValid(waitOptions.timeoutMs))
            return Promise.reject(new IosProcessError("IOS_PROCESS_INVALID"));
          if (waitOptions.signal.aborted)
            return Promise.reject(new IosProcessError("IOS_PROCESS_CANCELED"));
          controller = new AbortController();
          const signal = AbortSignal.any([waitOptions.signal, controller.signal]);
          const commandOptions: NativeCommandOptions = {
            cwd,
            env,
            signal,
            timeoutMs: waitOptions.timeoutMs,
            maxOutputBytes: MAX_OUTPUT,
            ...(args.includes("build")
              ? { onOutput: options.onBuildOutput, discardExcessOutput: true }
              : {}),
          };
          waitPromise = Promise.resolve()
            .then(() => {
              if (closed || signal.aborted) throw new IosProcessError("IOS_PROCESS_CANCELED");
              if (args.includes("build"))
                options.observations?.step({ step: "build", phase: "started" });
              return execute("xcodebuild", args, commandOptions);
            })
            .then((result) => {
              if (args.includes("build"))
                options.observations?.step({
                  step: "build",
                  phase: result.exitCode ? "failed" : "succeeded",
                });
              return result;
            })
            .catch((error) => {
              throw error instanceof IosProcessError ? error : mapError(error);
            });
          return waitPromise;
        },
        async terminate() {
          closed = true;
          controller?.abort();
          if (waitPromise) {
            try {
              await waitPromise;
            } catch (error) {
              if (error instanceof IosProcessError && error.code === "IOS_PROCESS_CLEANUP_FAILED")
                throw error;
              // The command owner has already awaited tree cleanup; build failure is not cleanup failure.
            }
          }
        },
      };
      return process;
    },
    run(executable, args, commandOptions) {
      if (executable !== "xcodebuild" && !isWatchOnlyCheck(executable, args))
        return Promise.reject(new IosProcessError("IOS_PROCESS_INVALID"));
      return execute(executable, Object.freeze([...args]), {
        ...commandOptions,
        cwd: commandOptions.cwd || factoryCwd,
        env: { ...factoryEnv, ...commandOptions.env },
        maxOutputBytes: MAX_OUTPUT,
      }).catch((error) => {
        throw mapError(error);
      });
    },
  };
}
