import { readFile, stat } from "node:fs/promises";
import path from "node:path";

/**
 * npm installs `opencode` on Windows as a `.cmd` file. Started through it, the server is a child
 * of `cmd.exe` rather than of the daemon, and it outlives a daemon that dies: Windows ends only
 * the daemon's direct children with it. Returns the executable the shim runs, or null when the
 * shim does anything else.
 */
export async function resolveOpenCodeShimTarget(shim: string): Promise<string | null> {
  if (path.extname(shim).toLowerCase() !== ".cmd") return null;
  try {
    const script = await readFile(shim, "utf8");
    const target = /"%(?:~dp0|dp0%)\\?([^"%]*opencode[^"%\\]*\.exe)"/i.exec(script)?.[1];
    if (!target) return null;
    const executable = path.resolve(path.dirname(shim), ...target.split("\\"));
    return (await stat(executable)).isFile() ? executable : null;
  } catch {
    return null;
  }
}
