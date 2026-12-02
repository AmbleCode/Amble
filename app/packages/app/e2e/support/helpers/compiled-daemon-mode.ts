import path from "node:path";
import { lstat, realpath } from "node:fs/promises";
export type E2EDaemonWorkerMode = "source" | "compiled";
const modeKey = "E2E_DAEMON_WORKER_MODE";
export type E2EEnvironment = Record<string, string | undefined>;
export function daemonWorkerMode(environment: E2EEnvironment = {}): E2EDaemonWorkerMode {
  const value = environment[modeKey];
  if (value === undefined) return "source";
  if (value !== "source" && value !== "compiled") throw new Error("E2E_DAEMON_WORKER_MODE_INVALID");
  return value;
}
export function stripDaemonWorkerMode(environment: E2EEnvironment): E2EEnvironment {
  return Object.fromEntries(
    Object.entries(environment).filter(([key]) => key.toUpperCase() !== modeKey),
  );
}
export function localSupervisorArguments(mode: E2EDaemonWorkerMode): string[] {
  return mode === "compiled" ? [] : ["--dev"];
}
/** Only frozen local emitted inputs; no source fallback or readiness assertion. */
export async function assertCompiledDaemonPrerequisites(
  serverDirectory: string,
  platform: NodeJS.Platform = process.platform,
): Promise<string[]> {
  const root = await realpath(serverDirectory);
  if (root !== path.resolve(serverDirectory) || (await lstat(serverDirectory)).isSymbolicLink())
    throw new Error("E2E_COMPILED_DAEMON_PREREQUISITE_DENIED");
  // The existing supervisor resolves this older location ahead of dist. Never select a different worker.
  try {
    await lstat(path.join(root, "server/server/daemon-worker.js"));
    throw new Error("E2E_COMPILED_DAEMON_WORKER_AMBIGUOUS");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const files = [
    path.join(root, "dist/server/server/daemon-worker.js"),
    path.join(root, "dist/server/features/workspaces/git-tools/replay-editor-entry.js"),
    ...(platform === "win32"
      ? [path.join(root, "dist/server/utils/native/windows/ProjectJobHost.exe")]
      : []),
  ];
  for (const file of files) {
    const relative = path.relative(root, file);
    const parts = relative.split(path.sep);
    try {
      for (let index = 0; index < parts.length; index++) {
        const segment = path.join(root, ...parts.slice(0, index + 1));
        const stats = await lstat(segment);
        if (
          stats.isSymbolicLink() ||
          (index === parts.length - 1
            ? !stats.isFile() || stats.nlink !== 1
            : !stats.isDirectory()) ||
          (await realpath(segment)) !== segment
        )
          throw new Error("E2E_COMPILED_DAEMON_PREREQUISITE_DENIED");
      }
    } catch (error) {
      if (error instanceof Error && error.message === "E2E_COMPILED_DAEMON_PREREQUISITE_DENIED")
        throw error;
      throw new Error("E2E_COMPILED_DAEMON_PREREQUISITE_MISSING", { cause: error });
    }
  }
  return files;
}
