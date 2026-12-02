import type { GitReplayRuntimeDependency } from "../../features/workspaces/git-replay-runtime/index.js";

/** Trusted process-local composition; never supplied by a client or environment. */
export interface DaemonWorkerRuntimeDependencies {
  gitReplayRuntime?: GitReplayRuntimeDependency;
}

/**
 * Importing this public entry starts no daemon, listeners, timers or helpers. The core worker
 * entry starts itself when loaded, so dependencies are not yet injectable; a git replay runtime
 * supplied here is not wired until the worker accepts it.
 */
export async function runDaemonWorker(
  _dependencies: DaemonWorkerRuntimeDependencies = {},
): Promise<void> {
  await import("../daemon-worker.js");
}
