import { execFile, type ChildProcess } from "node:child_process";

// Sending SIGKILL does not mean every member has finished exiting. Probe only
// this query's already-signalled group; never signal it again during waiting.
export async function waitForCliProcessGroupExit(
  pid: number,
  probe: (pid: number, signal: 0) => unknown = process.kill,
): Promise<void> {
  if (!Number.isSafeInteger(pid) || pid <= 1) {
    throw new RangeError("Invalid CLI process group");
  }
  // Match the existing Windows taskkill cleanup bound. An error stays a failed
  // query with its original diagnostic; it never returns collected output.
  const deadline = performance.now() + 5000;
  for (;;) {
    try {
      probe(-pid, 0);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ESRCH") return;
      throw error;
    }
    if (performance.now() >= deadline) {
      throw new Error("CLI process group cleanup did not finish within 5000ms");
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 10));
  }
}

// These are short-lived CLI queries/stop commands, never the detached daemon owner.
export function collectCliOutput(
  child: ChildProcess,
  options: { timeoutMs: number; maxBytes: number },
): Promise<{ stdout: string; stderr: string; exitCode: number | null }> {
  return new Promise((resolve, reject) => {
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let bytes = 0;
    let failure: Error | null = null;
    let settled = false;
    let closed = false;
    let terminationComplete = true;
    const finish = (exitCode: number | null) => {
      if (settled) return;
      if (failure && (!closed || !terminationComplete)) return;
      settled = true;
      clearTimeout(timer);
      if (failure) reject(failure);
      else
        resolve({
          stdout: Buffer.concat(stdout).toString(),
          stderr: Buffer.concat(stderr).toString(),
          exitCode,
        });
    };
    const stop = (message: string) => {
      if (failure || settled) return;
      failure = new Error(message);
      terminationComplete = false;
      clearTimeout(timer);
      // Keep the query pending until cleanup completes, so status coalescing also
      // prevents callers from spawning replacement processes during teardown.
      if (process.platform === "win32" && child.pid) {
        execFile(
          "taskkill.exe",
          ["/PID", String(child.pid), "/T", "/F"],
          { windowsHide: true, timeout: 5000 },
          () => {
            child.kill("SIGKILL");
            terminationComplete = true;
            finish(null);
          },
        );
      } else {
        let signalledGroup: number | undefined;
        try {
          if (child.pid) {
            process.kill(-child.pid, "SIGKILL");
            signalledGroup = child.pid;
          } else child.kill("SIGKILL");
        } catch {
          child.kill("SIGKILL");
        }
        if (signalledGroup) {
          void waitForCliProcessGroupExit(signalledGroup).then(
            () => {
              terminationComplete = true;
              finish(null);
              return undefined;
            },
            (error: unknown) => {
              // Preserve the original timeout/output-limit denial and expose
              // unconfirmed cleanup as its cause, never as successful output.
              failure = new Error(message, { cause: error });
              terminationComplete = true;
              finish(null);
              return undefined;
            },
          );
        } else {
          terminationComplete = true;
          finish(null);
        }
      }
    };
    const timer = setTimeout(
      () => stop("DESKTOP_CLI_TIMEOUT: CLI command timed out."),
      options.timeoutMs,
    );
    const collect = (target: Buffer[], data: Buffer) => {
      if (failure || settled) return;
      bytes += data.length;
      if (bytes > options.maxBytes) {
        stop("DESKTOP_CLI_OUTPUT_LIMIT: CLI command exceeded its output limit.");
      } else target.push(data);
    };
    child.stdout?.on("data", (data: Buffer) => collect(stdout, data));
    child.stderr?.on("data", (data: Buffer) => collect(stderr, data));
    child.once("error", (error) => {
      if (failure) return;
      failure = error;
      finish(null);
    });
    child.once("close", (exitCode) => {
      closed = true;
      finish(exitCode);
    });
  });
}
