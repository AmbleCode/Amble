import path from "node:path";
import { finished } from "node:stream/promises";
import { spawnOwnedPipedProcess, type OwnedPipedProcess } from "../../../utils/project-process.js";
import {
  createFlutterMachine,
  FlutterMachineRequestError,
  type FlutterMachineEvent,
} from "./flutter-machine.js";
import { assertFlutterAuthority, type FlutterContext } from "./flutter-project.js";
import type { FlutterInstalledSdk } from "./flutter-readiness.js";
import type { NativeLaunchObservations } from "./workspace-host.js";
import type { NativeCommandOptions } from "./command.js";
import type { FlutterBuildStorage } from "./flutter-device.js";

export interface FlutterRunnerInput extends FlutterContext {
  sdk: FlutterInstalledSdk;
  deviceId: string;
  environment: NodeJS.ProcessEnv;
  observations?: NativeLaunchObservations;
  onBuildOutput?: NativeCommandOptions["onOutput"];
  spawn?: typeof spawnOwnedPipedProcess;
  startupTimeoutMs?: number;
  launcher?: FlutterBuildStorage["launcher"];
}
function safeId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9._:-]{1,200}$/u.test(value);
}
function localDebugUri(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 2048) return undefined;
  try {
    const url = new URL(value);
    return ["http:", "ws:"].includes(url.protocol) &&
      ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) &&
      !!url.port &&
      !url.username &&
      !url.password
      ? value
      : undefined;
  } catch {
    return undefined;
  }
}
function progressStep(message: unknown) {
  if (typeof message !== "string") return undefined;
  if (/^Running (?:Gradle|Xcode)|^Xcode build|^Building|^Compiling/u.test(message))
    return "build" as const;
  if (message.startsWith("Installing")) return "install" as const;
  if (/^Launching|^Waiting for|^Connecting/u.test(message)) return "launch" as const;
  return undefined;
}
function compilerAppLog(text: string): boolean {
  return (
    /(?:^|\n)[^\r\n]{1,512}\.dart:\d+(?::\d+)?:\s*(?:Error|Warning|Info|Context):/u.test(text) ||
    /^(?:Error: Compilation failed|Hot reload was rejected|Failed to compile application)/mu.test(
      text,
    )
  );
}

/** One real owned Flutter machine lifetime. No arbitrary service URL or device can enter it. */
export async function startFlutterRunner(input: FlutterRunnerInput) {
  assertFlutterAuthority(input);
  if (!safeId(input.deviceId)) throw new Error("NATIVE_TARGET_DENIED");
  const controller = new AbortController();
  let child: OwnedPipedProcess | undefined;
  let machine: ReturnType<typeof createFlutterMachine> | undefined;
  let appId: string | undefined;
  let debugUri: string | undefined;
  let platformAppId: string | undefined;
  const earlyLogs: Array<{
    stream: "stdout" | "stderr";
    chunk: Uint8Array;
    level: "info" | "error";
  }> = [];
  let earlyLogBytes = 0;
  let epoch = 0;
  let detaching = false;
  let cleaning = false;
  let stopping: Promise<void> | undefined;
  let update: Promise<void> | undefined;
  let startupReject: ((error: Error) => void) | undefined;
  const progress = new Map<string, "build" | "install" | "launch">();
  const compilerOutput = (stream: "stdout" | "stderr", text: string) =>
    input.onBuildOutput?.({
      stream,
      chunk: new TextEncoder().encode(text.endsWith("\n") ? text : `${text}\n`),
    });
  const allowed = () => {
    assertFlutterAuthority(input);
    if (controller.signal.aborted) throw new Error("NATIVE_SESSION_STALE");
  };
  const ended = () => {
    controller.abort();
    startupReject?.(new Error("NATIVE_PREVIEW_FAILED"));
    input.observations?.runtimeState({ state: "ended", code: "NATIVE_CONSOLE_CLOSED" });
    void stop().catch(() => {});
  };
  const bindAppStart = (params: Record<string, unknown>) => {
    if (
      !safeId(params.appId) ||
      params.deviceId !== input.deviceId ||
      typeof params.directory !== "string" ||
      path.resolve(params.directory) !== path.resolve(input.root) ||
      params.mode !== "debug" ||
      params.launchMode !== (detaching ? "attach" : "run")
    )
      throw new Error("NATIVE_TARGET_DENIED");
    if (appId && appId !== params.appId) throw new Error("NATIVE_TARGET_DENIED");
    appId = params.appId;
  };
  const handleProgress = (params: Record<string, unknown>) => {
    if (typeof params.id !== "string" || params.id.length > 200) return;
    if (params.finished === true) {
      const step = progress.get(params.id);
      if (step) input.observations?.step({ step, phase: "succeeded" });
      progress.delete(params.id);
    } else {
      const step = progressStep(params.message);
      if (step && progress.size < 32) {
        progress.set(params.id, step);
        input.observations?.step({ step, phase: "started" });
      }
    }
  };
  const appLog = (params: Record<string, unknown>) => {
    if (params.appId !== appId || typeof params.log !== "string") return;
    const output = {
      stream: params.error === true ? ("stderr" as const) : ("stdout" as const),
      chunk: new TextEncoder().encode(params.log),
      level: params.error === true ? ("error" as const) : ("info" as const),
    };
    if (!platformAppId) {
      compilerOutput(output.stream, params.log);
      if (earlyLogs.length < 64 && earlyLogBytes + output.chunk.length <= 32 * 1024) {
        earlyLogs.push(output);
        earlyLogBytes += output.chunk.length;
      }
      return;
    }
    if (update && compilerAppLog(params.log)) {
      compilerOutput(output.stream, params.log);
      return;
    }
    input.observations?.runtime({ source: "flutter", ...output });
  };
  const daemonLog = (params: Record<string, unknown>) => {
    if ((!platformAppId || update) && typeof params.log === "string")
      compilerOutput(params.error === true ? "stderr" : "stdout", params.log);
  };
  const handleAppEvent = (event: FlutterMachineEvent, started: () => void) => {
    const { params } = event;
    if (event.event === "daemon.log") {
      daemonLog(params);
      return;
    }
    if (event.event === "app.start") {
      bindAppStart(params);
      return;
    }
    if (!appId || (params.appId !== undefined && params.appId !== appId)) return;
    switch (event.event) {
      case "app.started":
        if (params.appId !== appId) return;
        input.observations?.step({ step: "launch", phase: "succeeded" });
        if (platformAppId) input.observations?.runtimeState({ state: "streaming" });
        started();
        return;
      case "app.stop":
        if (params.appId === appId && !detaching) ended();
        return;
      case "app.debugPort":
        if (params.appId === appId) debugUri = localDebugUri(params.wsUri);
        return;
      case "app.log":
        appLog(params);
        return;
      case "app.progress":
        handleProgress(params);
        return;
    }
  };
  const open = async (attach = false) => {
    allowed();
    const current = ++epoch;
    appId = undefined;
    input.observations?.runtimeState({ state: "starting" });
    input.observations?.step({ step: "launch", phase: "started" });
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const finish = (error?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        startupReject = undefined;
        if (error) {
          reject(error);
          return;
        }
        resolve();
      };
      startupReject = (error) => finish(error);
      const timer = setTimeout(
        () => finish(new Error("NATIVE_PREVIEW_FAILED")),
        input.startupTimeoutMs ?? 120_000,
      );
      timer.unref?.();
      const args = [
        input.sdk.snapshot,
        "--suppress-analytics",
        "--no-version-check",
        attach ? "attach" : "run",
        "--machine",
        "--debug",
        "--no-pub",
        "--device-id",
        input.deviceId,
      ];
      if (attach) {
        if (!platformAppId || !debugUri) return finish(new Error("NATIVE_TARGET_DENIED"));
        args.push("--app-id", platformAppId, "--debug-url", debugUri);
      }
      machine = createFlutterMachine({
        send(line) {
          if (!cleaning) allowed();
          child?.stdin.write(line);
        },
        event(event) {
          if (current !== epoch) return;
          try {
            allowed();
            handleAppEvent(event, () => finish());
          } catch {
            finish(new Error("NATIVE_TARGET_DENIED"));
            ended();
          }
        },
        output(line) {
          if (current === epoch && (!settled || update)) compilerOutput("stdout", line);
        },
        failed(error) {
          finish(error);
          ended();
        },
      });
      try {
        const command = input.launcher?.executable ?? input.sdk.dart;
        const commandArgs = input.launcher
          ? [...input.launcher.args, input.sdk.dart, ...args]
          : args;
        child = (input.spawn ?? spawnOwnedPipedProcess)(command, commandArgs, {
          cwd: input.root,
          env: { ...input.environment, CI: "true", FLUTTER_ROOT: input.sdk.root },
          beforeSpawn: allowed,
        });
        child.stdout.on("data", (chunk: Uint8Array) => {
          if (current === epoch) machine?.push(chunk);
        });
        child.stderr.on("data", (chunk: Uint8Array) => {
          if (current === epoch && (!settled || update))
            input.onBuildOutput?.({ stream: "stderr", chunk });
        });
        const outputFailed = () => {
          if (current === epoch) {
            finish(new Error("NATIVE_PREVIEW_FAILED"));
            ended();
          }
        };
        child.stdout.on("error", outputFailed);
        child.stderr.on("error", outputFailed);
        child.once("error", () => {
          if (current === epoch) {
            finish(new Error("NATIVE_PREVIEW_FAILED"));
            ended();
          }
        });
        child.once("close", () => {
          if (current === epoch) {
            finish(new Error("NATIVE_PREVIEW_FAILED"));
            if (!detaching) ended();
          }
        });
      } catch {
        finish(new Error("NATIVE_PREVIEW_FAILED"));
      }
    });
    allowed();
  };
  async function stop(): Promise<void> {
    if (stopping) return stopping;
    cleaning = true;
    controller.abort();
    input.signal.removeEventListener("abort", revoked);
    const owned = child;
    stopping = Promise.resolve()
      .then(async () => {
        if (appId && machine)
          await machine
            .request("app.stop", { appId }, AbortSignal.timeout(3000), 3000)
            .catch(() => {});
        ++epoch;
        machine?.dispose();
        earlyLogs.length = 0;
        earlyLogBytes = 0;
        if (owned) {
          await owned.stop();
          await Promise.all([
            finished(owned.stdout, { cleanup: true }),
            finished(owned.stderr, { cleanup: true }),
          ]);
        }
        child = undefined;
        return undefined;
      })
      .catch((error) => {
        stopping = undefined;
        throw error;
      });
    return stopping;
  }
  const revoked = () => {
    controller.abort();
    startupReject?.(new Error("NATIVE_TARGET_DENIED"));
    void stop().catch(() => {});
  };
  input.signal.addEventListener("abort", revoked, { once: true });
  try {
    await open();
  } catch (error) {
    await stop();
    throw error;
  }
  return {
    signal: controller.signal,
    stop,
    confirmApplicationIdentity(value: string) {
      allowed();
      if (!/^[A-Za-z][A-Za-z0-9_.-]{1,199}$/u.test(value)) throw new Error("NATIVE_TARGET_DENIED");
      if (platformAppId && platformAppId !== value) throw new Error("NATIVE_TARGET_DENIED");
      platformAppId = value;
      input.observations?.runtimeState({ state: "streaming" });
      for (const output of earlyLogs) input.observations?.runtime({ source: "flutter", ...output });
      earlyLogs.length = 0;
      earlyLogBytes = 0;
    },
    async reload(mode: "hot-reload" | "hot-restart", signal: AbortSignal): Promise<void> {
      allowed();
      if (update) return Promise.reject(new Error("NATIVE_PREVIEW_BUSY"));
      const step = mode;
      input.observations?.step({ step, phase: "started" });
      update = (async () => {
        if (!appId || !machine || signal.aborted) throw new Error("NATIVE_SESSION_STALE");
        const result = await machine.request(
          "app.restart",
          {
            appId,
            fullRestart: mode === "hot-restart",
            pause: false,
            reason: "manual",
            debounce: false,
          },
          AbortSignal.any([signal, input.signal, controller.signal]),
        );
        allowed();
        if (
          result &&
          typeof result === "object" &&
          typeof (result as { message?: unknown }).message === "string"
        ) {
          const message = (result as { message: string }).message;
          if (compilerAppLog(message)) compilerOutput("stderr", message);
        }
        if (
          !result ||
          typeof result !== "object" ||
          !Number.isSafeInteger((result as { code?: unknown }).code)
        )
          throw new Error("NATIVE_PREVIEW_FAILED");
        if ((result as { code: number }).code !== 0)
          throw new FlutterMachineRequestError("rejected");
        input.observations?.step({ step, phase: "succeeded" });
      })()
        .catch(async (error) => {
          input.observations?.step({ step, phase: "failed" });
          // An unacknowledged restart may still be reading source. Keep this update
          // pending until the owned compiler tree and both output streams are reaped.
          // The aborted lease also keeps the host's failed-cleanup reservation alive
          // if stop cannot confirm cleanup; only an acknowledged rejection is safe.
          if (!(error instanceof FlutterMachineRequestError && error.kind === "rejected"))
            await stop();
          throw error;
        })
        .finally(() => {
          update = undefined;
        });
      return update;
    },
    async reattach() {
      allowed();
      if (!platformAppId || !debugUri || !appId || !machine || update)
        throw new Error("NATIVE_TARGET_DENIED");
      detaching = true;
      try {
        const result = await machine.request("app.detach", { appId }, input.signal);
        if (result !== true) throw new Error("NATIVE_PREVIEW_FAILED");
        ++epoch;
        machine.dispose();
        await child?.stop();
        child = undefined;
        await open(true);
      } catch (error) {
        await stop();
        throw error;
      } finally {
        detaching = false;
      }
    },
  };
}
