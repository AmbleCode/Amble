import path from "node:path";

/** Derive one fixed package entry from the executing supervisor, never a client/env path. */
export function packagedReplayWorkerEntry(currentScriptPath: string): string | null {
  if (
    !path.isAbsolute(currentScriptPath) ||
    currentScriptPath.includes("\0") ||
    currentScriptPath.includes("\r") ||
    currentScriptPath.includes("\n")
  )
    throw new Error("PACKAGED_WORKER_PATH_DENIED");
  const marker = `${path.sep}node_modules${path.sep}@getpaseo${path.sep}server${path.sep}`;
  const index = currentScriptPath.lastIndexOf(marker);
  if (index < 0) return null;
  const archive = currentScriptPath.slice(0, index);
  if (path.basename(archive) !== "app.asar") return null;
  const relative = currentScriptPath.slice(index + marker.length);
  if (relative !== path.join("dist", "scripts", "supervisor-entrypoint.js"))
    throw new Error("PACKAGED_WORKER_PATH_DENIED");
  return path.join(
    archive,
    "dist",
    "features",
    "workspaces",
    "git-replay-runtime",
    "daemon-worker-entry.js",
  );
}
