// Modified by Amble Contributors. See app/MODIFICATIONS.md.
interface WorkerStatus {
  pid: number;
  serverId: string;
  version: string | null;
}
interface StatusReader {
  getStatus: () => Promise<WorkerStatus>;
  signal?: AbortSignal;
}

export interface HostRestartDeps extends StatusReader {
  restartServer: (reason: string) => Promise<unknown>;
}

/** Acknowledgment starts the wait; only a different ready worker completes it. */
export async function restartHostAndWait(
  hostServerId: string,
  reason: string,
  deps: HostRestartDeps,
): Promise<void> {
  const previous = await readSelectedWorker(hostServerId, deps);
  throwIfHostOperationAborted(deps.signal);
  let acknowledged = false;
  try {
    await deps.restartServer(reason);
    acknowledged = true;
  } catch (error) {
    if (!isReconnectFailure(error)) throw error;
  }
  try {
    await observeReplacement(previous, deps);
  } catch (error) {
    throw new Error(`Restart acknowledged: ${acknowledged}. ${String(error)}`, { cause: error });
  }
}

export async function updateHostAndWait(
  hostServerId: string,
  deps: StatusReader & {
    updateDaemon: () => Promise<{
      success: boolean;
      error: string | null;
      newVersion: string | null;
    }>;
  },
): Promise<{ workerVersion: string }> {
  const previous = await readSelectedWorker(hostServerId, deps);
  const installed = await deps.updateDaemon();
  if (!installed.success) throw new Error(installed.error ?? "Package installation failed");
  try {
    const worker = await observeReplacement(previous, deps);
    if (!worker.version || !installed.newVersion || worker.version !== installed.newVersion) {
      throw new Error(
        `Expected installed version ${installed.newVersion ?? "unknown"}; observed worker ${worker.version}.`,
      );
    }
    return { workerVersion: worker.version };
  } catch (error) {
    throw new Error(
      `Package installed; replacement worker version was not confirmed. ${String(error)}`,
      { cause: error },
    );
  }
}

async function readSelectedWorker(serverId: string, deps: StatusReader): Promise<WorkerStatus> {
  throwIfHostOperationAborted(deps.signal);
  const worker = await deps.getStatus();
  throwIfHostOperationAborted(deps.signal);
  if (worker.serverId !== serverId) throw new Error("Daemon identity changed");
  return worker;
}

async function observeReplacement(
  previous: WorkerStatus,
  deps: StatusReader,
): Promise<WorkerStatus> {
  const deadline = Date.now() + 600_000;
  while (Date.now() < deadline) {
    throwIfHostOperationAborted(deps.signal);
    try {
      const current = await readSelectedWorker(previous.serverId, deps);
      if (current.pid !== previous.pid) return current;
    } catch (error) {
      if (!isReconnectFailure(error)) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Replacement worker could not be confirmed. Check daemon status and logs.");
}

function isReconnectFailure(error: unknown): boolean {
  return Boolean(
    error &&
    typeof error === "object" &&
    "code" in error &&
    ["DAEMON_CONNECTION_LOST", "DAEMON_REQUEST_TIMEOUT"].includes(String(error.code)),
  );
}

function throwIfHostOperationAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) return;
  // React Native may expose only `aborted`; web reasons can also be null.
  if ("reason" in signal) throw signal.reason;
  const error = new Error("Host operation cancelled");
  error.name = "AbortError";
  throw error;
}
