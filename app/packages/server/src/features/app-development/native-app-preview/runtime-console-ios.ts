import { runNativeCommand } from "./command.js";
import type { NativeCommandResult } from "./types.js";
import type { NativeLaunchObservations } from "./workspace-host.js";
import { startNativeConsoleProcess } from "./runtime-console-process.js";

/** Public simctl app console, documented in Apple's WWDC19 session 418. No system log stream. */
export async function launchIosAppConsole(options: {
  simulatorId: string;
  bundleId: string;
  cwd: string;
  env: NodeJS.ProcessEnv;
  signal: AbortSignal;
  authorize(): boolean;
  verifyTarget(signal: AbortSignal): Promise<boolean>;
  observations: NativeLaunchObservations;
  fallback(): Promise<NativeCommandResult>;
  run?: typeof runNativeCommand;
  spawn?: Parameters<typeof startNativeConsoleProcess>[0]["spawn"];
}) {
  const { observations } = options;
  const allowed = () => !options.signal.aborted && options.authorize();
  if (
    !/^[A-Fa-f0-9-]{36}$/u.test(options.simulatorId) ||
    !/^[A-Za-z0-9][A-Za-z0-9.-]*(?:\.[A-Za-z0-9-]+)+$/u.test(options.bundleId)
  )
    throw new Error("NATIVE_TARGET_DENIED");
  if (!allowed() || !(await options.verifyTarget(options.signal)))
    throw new Error("NATIVE_TARGET_DENIED");
  let supported = false;
  try {
    const help = await (options.run ?? runNativeCommand)("xcrun", ["simctl", "help", "launch"], {
      cwd: options.cwd,
      env: options.env,
      signal: options.signal,
      timeoutMs: 5000,
      maxOutputBytes: 64 * 1024,
    });
    supported = help.exitCode === 0 && `${help.stdout}\n${help.stderr}`.includes("--console-pty");
  } catch {
    /* Capture support is optional; a denied app launch still fails in its existing owner. */
  }
  if (!allowed()) throw new Error("NATIVE_TARGET_DENIED");
  if (!supported) {
    observations.runtimeState({ state: "unavailable", code: "NATIVE_CONSOLE_UNAVAILABLE" });
    return { result: await options.fallback(), source: undefined };
  }
  let ready = false;
  let abandoned = false;
  let scopeLost = false;
  let text = "";
  let complete!: () => void;
  let fail!: () => void;
  const startup = new Promise<void>((resolve, reject) => {
    complete = resolve;
    fail = () => reject(new Error("NATIVE_IOS_LAUNCH_FAILED"));
  });
  const source = startNativeConsoleProcess({
    executable: "xcrun",
    args: ["simctl", "launch", "--console-pty", options.simulatorId, options.bundleId],
    cwd: options.cwd,
    // simctl block-buffers its own "bundle: pid" line on a pipe (seen with Xcode 27.2) and
    // only releases it when the app exits, while app output passes straight through.
    env: { ...options.env, NSUnbufferedIO: "YES" },
    signal: options.signal,
    authorize: options.authorize,
    spawn: options.spawn,
    verify: async () => {
      const owned = await options.verifyTarget(options.signal);
      if (!owned) scopeLost = true;
      return owned;
    },
    output(stream, chunk) {
      if (!ready) {
        text += new TextDecoder().decode(chunk);
        if (text.length > 8192) {
          fail();
          return;
        }
        for (const line of text.split(/\r?\n/u)) {
          if (!line.startsWith(`${options.bundleId}: `)) continue;
          if (/^[1-9]\d*$/u.test(line.slice(options.bundleId.length + 2).trim())) {
            ready = true;
            observations.runtimeState({ state: "streaming" });
            complete();
            break;
          }
        }
        if (!ready) return;
        text = "";
      }
      observations.runtime({
        source: stream === "stdout" ? "app-stdout" : "app-stderr",
        stream,
        chunk,
      });
    },
    ended() {
      if (abandoned) return;
      if (!ready) fail();
      observations.runtimeState({ state: "ended", code: "NATIVE_CONSOLE_CLOSED" });
    },
    unavailable() {
      if (abandoned) return;
      if (!ready) fail();
      observations.runtimeState({ state: "unavailable", code: "NATIVE_CONSOLE_SCOPE_LOST" });
    },
    limited: () =>
      observations.runtimeState({ state: "streaming", code: "NATIVE_CONSOLE_LIMIT_REACHED" }),
  });
  const abort = () => fail();
  options.signal.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(fail, 15_000);
  timer.unref?.();
  try {
    if (options.signal.aborted) fail();
    await startup;
    if (!allowed()) throw new Error("NATIVE_TARGET_DENIED");
    return { source, result: { exitCode: 0, stdout: "", stderr: "" } };
  } catch (error) {
    // The console is optional. Without a launch line, keep the ordinary owned app launch;
    // revocation, cancellation and a target that is no longer ours still refuse.
    const recoverable = !ready && !scopeLost && allowed();
    abandoned = recoverable;
    await source.stop();
    if (!recoverable || !allowed() || !(await options.verifyTarget(options.signal))) throw error;
    observations.runtimeState({ state: "unavailable", code: "NATIVE_CONSOLE_UNAVAILABLE" });
    return { result: await options.fallback(), source: undefined };
  } finally {
    clearTimeout(timer);
    options.signal.removeEventListener("abort", abort);
  }
}
