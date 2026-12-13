// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { execFile, spawn, type ChildProcess, type SpawnOptions } from "node:child_process";
import { once } from "node:events";
import net from "node:net";
import path from "node:path";

const SERVER_DIR = path.resolve(__dirname, "../../../../server");

/**
 * Runs a repo-local TypeScript entrypoint through Node's own tsx loader instead
 * of the `node_modules/.bin/tsx` shim.
 *
 * The shim is a platform trap, not a convenience: on Windows it is `tsx.cmd`,
 * and Node refuses to spawn `.cmd`/`.bat` without `shell: true` (EINVAL, from
 * the CVE-2024-27980 mitigation). Opting into `shell: true` to get around that
 * trades one bug for three — argv is concatenated unescaped (DEP0190), a path
 * containing spaces splits, and the kill signal lands on `cmd.exe` while the
 * real child keeps the port. Spawning `process.execPath` has none of those
 * properties and is byte-identical on POSIX, so there is no platform branch.
 *
 * tsx reads the tsconfig of the working directory. The app's allows JavaScript, which makes tsx
 * prefer a dependency's shipped `index.ts` over its `index.js`, so these server processes start
 * from the server package unless the caller says otherwise.
 */
export function spawnTsx(entrypoint: string, args: string[], options: SpawnOptions): ChildProcess {
  if (entrypoint.startsWith("-")) {
    throw new Error(`TypeScript entrypoint must be a path, received ${entrypoint}`);
  }
  return spawn(process.execPath, ["--import", "tsx", "--", entrypoint, ...args], {
    cwd: SERVER_DIR,
    ...options,
  });
}

/**
 * Terminates a child and everything it forked, then waits for the exit.
 *
 * `child.kill()` on Windows maps to `TerminateProcess` against the direct child
 * only. Metro and the daemon supervisor both fork workers, so the signal leaves
 * grandchildren holding the listening port and the next run fails to bind.
 * `taskkill /T` walks the tree; POSIX keeps the SIGTERM-then-SIGKILL ladder.
 */
export async function killProcessTree(child: ChildProcess | null): Promise<void> {
  if (!child || hasExited(child)) return;
  const exited = once(child, "exit").then(() => undefined);

  if (process.platform === "win32") {
    const pid = child.pid;
    if (pid === undefined) {
      throw new Error("Cannot terminate a Windows process tree without a PID");
    }

    // Register the exit listener before taskkill to avoid missing a fast exit.
    // Bound taskkill itself so a stuck system utility cannot hang teardown.
    const completed = Promise.withResolvers<Error | null>();
    execFile("taskkill", ["/pid", String(pid), "/T", "/F"], { timeout: 5_000 }, (error) =>
      completed.resolve(error),
    );
    const taskkillError = await completed.promise;
    if (taskkillError && !hasExited(child)) {
      try {
        child.kill("SIGKILL");
      } catch {
        // The child can exit between the state check and the direct kill.
      }
      await waitForExitOrTimeout(exited, 5_000);
      throw new Error(`Failed to terminate process tree for PID ${pid}`, { cause: taskkillError });
    }
    if (!hasExited(child) && !(await waitForExitOrTimeout(exited, 5_000))) {
      throw new Error(`Process tree for PID ${pid} did not exit after taskkill`);
    }
    return;
  }

  child.kill("SIGTERM");
  if (await waitForExitOrTimeout(exited, 5_000)) return;

  child.kill("SIGKILL");
  if (!(await waitForExitOrTimeout(exited, 5_000))) {
    throw new Error(`Process ${String(child.pid)} did not exit after SIGKILL`);
  }
}

/** Only call this with the child and ephemeral port allocated by this fixture. */
export async function stopOwnedListeningProcess(
  child: ChildProcess,
  port: number,
  requestShutdown?: () => Promise<void>,
): Promise<void> {
  let shutdownError: unknown;
  if (requestShutdown && !hasExited(child)) {
    try {
      await requestShutdown();
    } catch (error) {
      shutdownError = error;
      // The RPC failed. Terminate only the child we spawned and still verify
      // the owned listener is gone before reporting the original failure.
      if (!hasExited(child)) child.kill("SIGTERM");
    }
  } else if (process.platform === "win32" && !hasExited(child)) {
    // Metro is the direct Node child. This avoids taskkill when it exits cleanly.
    child.kill("SIGTERM");
  } else if (!requestShutdown) {
    await killProcessTree(child);
  }

  if (await waitForExitAndPortRelease(child, port, 15_000)) {
    if (shutdownError) throw shutdownError;
    return;
  }
  if (!hasExited(child)) await killProcessTree(child);
  if (!(await waitForExitAndPortRelease(child, port, 5_000))) {
    throw new Error(
      `Owned process ${String(child.pid)} or its listener on port ${port} did not stop`,
    );
  }
  if (shutdownError) throw shutdownError;
}

/** For a direct fixture child before it has announced its listening port. */
export async function stopOwnedChild(child: ChildProcess): Promise<void> {
  if (hasExited(child)) return;
  if (process.platform !== "win32") return killProcessTree(child);
  const exited = once(child, "exit").then(() => undefined);
  child.kill("SIGTERM");
  if (!(await waitForExitOrTimeout(exited, 5_000))) {
    throw new Error(`Owned child ${String(child.pid)} did not exit after termination`);
  }
}

async function waitForExitAndPortRelease(
  child: ChildProcess,
  port: number,
  timeoutMs: number,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (hasExited(child) && !(await isListening(port))) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return hasExited(child) && !(await isListening(port));
}

async function isListening(port: number): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host: "127.0.0.1", port });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", (error: NodeJS.ErrnoException) => {
      socket.destroy();
      if (error.code === "ECONNREFUSED") resolve(false);
      else reject(error);
    });
    socket.setTimeout(1_000, () => {
      socket.destroy();
      resolve(true);
    });
  });
}

function hasExited(child: ChildProcess): boolean {
  return child.exitCode !== null || child.signalCode !== null;
}

async function waitForExitOrTimeout(exited: Promise<void>, timeoutMs: number): Promise<boolean> {
  const timedOut = Promise.withResolvers<boolean>();
  const timeout = setTimeout(() => timedOut.resolve(false), timeoutMs);
  try {
    return await Promise.race([exited.then(() => true), timedOut.promise]);
  } finally {
    clearTimeout(timeout);
  }
}
