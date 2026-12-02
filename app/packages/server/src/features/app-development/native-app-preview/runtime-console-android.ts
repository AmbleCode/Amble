import { runNativeCommand } from "./command.js";
import type { NativeLaunchObservations } from "./workspace-host.js";
import { startNativeConsoleProcess } from "./runtime-console-process.js";

/** PID and process start identity are private host data; no device-wide log request exists. */
export async function startAndroidRuntimeConsole(options: {
  adb: string;
  serial: string;
  applicationId: string;
  cwd: string;
  env: NodeJS.ProcessEnv;
  signal: AbortSignal;
  authorize(): boolean;
  verifyTarget(signal: AbortSignal): Promise<boolean>;
  observations: NativeLaunchObservations;
  run?: typeof runNativeCommand;
  spawn?: Parameters<typeof startNativeConsoleProcess>[0]["spawn"];
}) {
  const { observations } = options;
  const run = options.run ?? runNativeCommand;
  const command = (args: string[]) =>
    run(options.adb, ["-s", options.serial, "shell", ...args], {
      cwd: options.cwd,
      env: options.env,
      signal: options.signal,
      timeoutMs: 5000,
      maxOutputBytes: 8192,
    });
  const allowed = () => !options.signal.aborted && options.authorize();
  if (
    !/^emulator-\d{1,5}$/u.test(options.serial) ||
    !/^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/u.test(options.applicationId)
  )
    throw new Error("NATIVE_TARGET_DENIED");
  try {
    if (!allowed() || !(await options.verifyTarget(options.signal)))
      throw new Error("NATIVE_TARGET_DENIED");
    const result = await command(["pidof", "-s", options.applicationId]);
    const pid = result.stdout.trim();
    if (result.exitCode || !/^[1-9]\d{0,9}$/u.test(pid))
      throw new Error("NATIVE_CONSOLE_UNAVAILABLE");
    const identity = async () => {
      if (!allowed() || !(await options.verifyTarget(options.signal))) return null;
      const [stat, name] = await Promise.all([
        command(["cat", `/proc/${pid}/stat`]),
        command(["cat", `/proc/${pid}/cmdline`]),
      ]);
      if (
        !allowed() ||
        stat.exitCode ||
        name.exitCode ||
        name.stdout.split("\0")[0] !== options.applicationId
      )
        return null;
      const processStat = /^(\d+) \(.*\) (.*)$/u.exec(stat.stdout.trim());
      if (processStat?.[1] !== pid) return null;
      const fields = processStat[2]!.split(/\s+/u);
      const start = fields?.[19];
      return start && /^\d+$/u.test(start) ? `${pid}:${start}` : null;
    };
    const initial = await identity();
    if (!initial) throw new Error("NATIVE_CONSOLE_UNAVAILABLE");
    // Start at the device's current clock rather than replaying a PID's buffered
    // history, which may belong to an earlier process that used the same PID.
    const clock = await command(["date", "+%m-%dT%H:%M:%S.%N"]);
    const timestamp = /^(\d\d-\d\d)T(\d\d:\d\d:\d\d)\.(\d{3})\d*$/u.exec(clock.stdout.trim());
    if (clock.exitCode || !timestamp || (await identity()) !== initial)
      throw new Error("NATIVE_CONSOLE_UNAVAILABLE");
    const since = `${timestamp[1]} ${timestamp[2]}.${timestamp[3]}`;
    let partial = "";
    const decoder = new TextDecoder();
    const source = startNativeConsoleProcess({
      executable: options.adb,
      args: ["-s", options.serial, "logcat", `--pid=${pid}`, "-v", "threadtime", "-T", since],
      cwd: options.cwd,
      env: options.env,
      signal: options.signal,
      authorize: options.authorize,
      spawn: options.spawn,
      verify: async () => (await identity()) === initial,
      output(stream, chunk) {
        if (stream === "stderr") return;
        partial += decoder.decode(chunk, { stream: true });
        const lines = partial.split("\n");
        partial = lines.pop() ?? "";
        if (partial.length > 8192) {
          partial = "";
          observations.runtimeState({ state: "streaming", code: "NATIVE_CONSOLE_LIMIT_REACHED" });
        }
        for (const line of lines) {
          const match = /^\d\d-\d\d\s+[\d:.]+\s+(\d+)\s+\d+\s+([VDIWEF])\s+[^:]*:\s?(.*)$/u.exec(
            line,
          );
          if (match?.[1] !== pid) continue;
          const priority = match[2]!;
          let level: "debug" | "info" | "warning" | "error" = "info";
          if (priority === "V" || priority === "D") level = "debug";
          else if (priority === "W") level = "warning";
          else if (priority === "E" || priority === "F") level = "error";
          observations.runtime({
            source: "android-logcat",
            stream: "stdout",
            level,
            chunk: new TextEncoder().encode(`${match[3]}\n`),
          });
        }
      },
      ended: () => observations.runtimeState({ state: "ended", code: "NATIVE_CONSOLE_CLOSED" }),
      unavailable: () =>
        observations.runtimeState({ state: "unavailable", code: "NATIVE_CONSOLE_SCOPE_LOST" }),
      limited: () =>
        observations.runtimeState({ state: "streaming", code: "NATIVE_CONSOLE_LIMIT_REACHED" }),
    });
    observations.runtimeState({ state: "streaming" });
    return source;
  } catch {
    observations.runtimeState({ state: "unavailable", code: "NATIVE_CONSOLE_UNAVAILABLE" });
    return undefined;
  }
}
