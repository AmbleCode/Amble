import { watch } from "node:fs";
import { realpath } from "node:fs/promises";
import { basename, dirname, isAbsolute, join } from "node:path";

export interface DirectoryWatcher {
  close(): void;
  on(event: "error", listener: (error: Error) => void): unknown;
}

/**
 * The spelling of `directory` to hand to `fs.watch`. Every watch on a path that
 * came from outside the daemon must go through this first.
 *
 * Windows reports events under their long names. When the watched path holds an
 * 8.3 short name (`C:\\Users\\example~1`), libuv finds that an event is not under
 * the watched path and aborts the whole process (`!_wcsnicmp(filename, dir,
 * dirlen)` in `fs-event.c`), which no `try` or `error` listener can catch. The
 * promise form of `realpath` expands short names; `realpathSync` does not.
 */
export async function watchablePath(directory: string): Promise<string> {
  if (process.platform !== "win32") return directory;
  try {
    return await realpath(directory);
  } catch {
    // The directory may appear later, so expand the part of the path that exists.
    const parent = dirname(directory);
    if (parent === directory) return directory;
    return join(await watchablePath(parent), basename(directory));
  }
}

/**
 * `fs.watch` for a directory, except that removing the directory itself closes
 * the watcher and emits one ENOENT `error`.
 */
export function watchDirectory(
  directory: string,
  options: { recursive: boolean },
  listener: (eventType: string, filename: string | null) => void,
): DirectoryWatcher {
  const watcher = watch(directory, options, (eventType, filename) => {
    // On Windows, Node reports removal of the watched directory as a "rename"
    // named by the directory's own absolute path (children are relative). It
    // never emits "error" and repeats that event in a tight loop, pinning a CPU
    // core, until the watcher is closed (getpaseo/paseo#12675). macOS reports
    // every child of a watch on "/" by absolute path, so the check is Windows-only.
    if (process.platform === "win32" && filename !== null && isAbsolute(filename)) {
      watcher.close();
      watcher.emit("error", watchedDirectoryRemoved(directory));
      return;
    }
    listener(eventType, filename);
  });
  return watcher;
}

function watchedDirectoryRemoved(directory: string): Error {
  return Object.assign(new Error(`Watched directory was removed: ${directory}`), {
    code: "ENOENT",
    path: directory,
  });
}
