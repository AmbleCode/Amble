import { execFile } from "node:child_process";
import { promisify } from "node:util";

export type LoginctlRun = (args: string[]) => Promise<string>;

const execFileAsync = promisify(execFile);
const runLoginctl: LoginctlRun = async (args) =>
  (await execFileAsync("loginctl", args, { timeout: 1_000 })).stdout;

/**
 * Whether the signed-in user's graphical session is locked, from logind's `LockedHint`, which the
 * GNOME and KDE lock screens set. Electron reports no lock events on Linux. Asked only to explain
 * a desktop failure; it never admits or refuses anything. Unknown reads as unlocked.
 */
export async function readLinuxScreenLocked(
  run: LoginctlRun = runLoginctl,
  uid: number | undefined = process.getuid?.(),
  sessionId: string | undefined = process.env.XDG_SESSION_ID,
): Promise<boolean> {
  try {
    const id =
      sessionId ||
      (uid === undefined
        ? ""
        : (await run(["show-user", String(uid), "-p", "Display", "--value"])).trim());
    if (!id) return false;
    return (await run(["show-session", id, "-p", "LockedHint", "--value"])).trim() === "yes";
  } catch {
    return false;
  }
}
