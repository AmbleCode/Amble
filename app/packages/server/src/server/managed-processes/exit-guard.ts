// Exit handlers only run synchronous work.
// oxlint-disable-next-line paseo/no-sync-io
import { spawnSync, type ChildProcess } from "node:child_process";
import path from "node:path";

const guarded = new Set<ChildProcess>();
let installed = false;

/**
 * Stops a helper server, and everything below it, if this process exits without having stopped
 * it: a shutdown that ran out of time, a lost supervisor or a fatal error. Only synchronous work
 * runs during `exit`. A killed or crashed process never gets here; the managed process ledger
 * covers that at the next start.
 *
 * The child must be a real process this daemon spawned, detached on POSIX so that it leads its
 * own process group.
 */
export function stopWithDaemon(child: ChildProcess): void {
  if (!child.pid) return;
  if (!installed) {
    installed = true;
    process.on("exit", stopGuarded);
  }
  guarded.add(child);
  child.once("exit", () => guarded.delete(child));
}

function stopGuarded(): void {
  for (const child of guarded) {
    const pid = child.pid;
    if (!pid || child.exitCode !== null || child.signalCode !== null) continue;
    try {
      if (process.platform === "win32") {
        spawnSync(
          path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "taskkill.exe"),
          ["/pid", String(pid), "/T", "/F"],
          { stdio: "ignore", windowsHide: true, timeout: 5_000 },
        );
      } else {
        process.kill(-pid, "SIGKILL");
      }
    } catch {
      // Already gone.
    }
  }
  guarded.clear();
}
