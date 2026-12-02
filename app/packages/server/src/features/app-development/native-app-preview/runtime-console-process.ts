import { finished } from "node:stream/promises";
import { spawnOwnedPipedProcess } from "../../../utils/project-process.js";

/** Internal process transport: callers supply a fixed app-scoped command, never request argv. */
export function startNativeConsoleProcess(options: {
  executable: string;
  args: readonly string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  signal: AbortSignal;
  authorize(): boolean;
  verify?(): Promise<boolean>;
  output(stream: "stdout" | "stderr", chunk: Uint8Array): void;
  ended(): void;
  unavailable(): void;
  limited(): void;
  spawn?: typeof spawnOwnedPipedProcess;
}) {
  const allowed = () => {
    try {
      return !options.signal.aborted && options.authorize();
    } catch {
      return false;
    }
  };
  if (!allowed()) throw new Error("NATIVE_TARGET_DENIED");
  const child = (options.spawn ?? spawnOwnedPipedProcess)(options.executable, options.args, {
    cwd: options.cwd,
    env: { ...options.env },
    beforeSpawn() {
      if (!allowed()) throw new Error("NATIVE_TARGET_DENIED");
    },
  });
  let closed = false;
  let pending = Promise.resolve();
  let pendingBytes = 0;
  let stopping: Promise<void> | undefined;
  const drains = [
    finished(child.stdout, { cleanup: true }).catch(() => undefined),
    finished(child.stderr, { cleanup: true }).catch(() => undefined),
  ];
  const stop = (): Promise<void> => {
    if (stopping) return stopping;
    clearInterval(guard);
    options.signal.removeEventListener("abort", abort);
    stopping = Promise.resolve()
      .then(async () => {
        let failure: unknown;
        let drainExpired = false;
        const deadline = setTimeout(() => {
          drainExpired = true;
          child.stdout.destroy();
          child.stderr.destroy();
        }, 5000);
        deadline.unref?.();
        try {
          try {
            await child.stop();
          } catch (error) {
            failure = error;
          }
          await Promise.all(drains);
          await pending;
          if (failure) throw failure;
          if (drainExpired) throw new Error("NATIVE_CONSOLE_CLEANUP_FAILED");
          return undefined;
        } finally {
          closed = true;
          clearTimeout(deadline);
          child.stdout.off("data", stdout);
          child.stderr.off("data", stderr);
          child.off("error", error);
          child.off("exit", exit);
        }
      })
      .catch((error) => {
        stopping = undefined;
        throw error;
      });
    return stopping;
  };
  const abort = () => {
    void stop().catch(() => {});
  };
  const append = (stream: "stdout" | "stderr") => (chunk: Uint8Array) => {
    if (closed || !allowed()) {
      abort();
      return;
    }
    if (chunk.byteLength > 64 * 1024 || pendingBytes + chunk.byteLength > 128 * 1024) {
      options.limited();
      return;
    }
    const bytes = Uint8Array.from(chunk);
    pendingBytes += bytes.byteLength;
    pending = pending
      .then(async () => {
        if (closed || !allowed()) return undefined;
        if (options.verify && !(await options.verify())) {
          options.unavailable();
          abort();
          return undefined;
        }
        if (!closed && allowed()) options.output(stream, bytes);
        return undefined;
      })
      .catch(() => {
        options.unavailable();
        abort();
      })
      .finally(() => {
        pendingBytes -= bytes.byteLength;
      });
  };
  const stdout = append("stdout"),
    stderr = append("stderr");
  const error = () => {
    options.unavailable();
    abort();
  };
  // An exit notification can precede the final pipe data. Keep accepted app bytes
  // until both owned streams and their scope checks settle.
  const exit = () => {
    void stop().then(
      () => options.ended(),
      () => options.unavailable(),
    );
  };
  child.stdout.on("data", stdout);
  child.stderr.on("data", stderr);
  child.on("error", error);
  child.on("exit", exit);
  const guard = setInterval(() => {
    if (!allowed()) abort();
  }, 500);
  guard.unref?.();
  options.signal.addEventListener("abort", abort, { once: true });
  if (options.signal.aborted) abort();
  return { stop, child };
}
