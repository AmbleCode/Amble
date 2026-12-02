/** The narrow client surface the merged result summary needs. */
export interface CrossHostResultClient {
  fetchAgent(
    agentId: string,
  ): Promise<{ agent: { status: string; lastError?: string; title?: string | null } } | null>;
  waitForFinish(
    agentId: string,
    timeoutMs?: number,
  ): Promise<{ status: string; lastMessage: string | null; error: string | null }>;
  getCheckoutDiff(
    cwd: string,
    compare: { mode: "uncommitted" },
  ): Promise<{
    files: readonly {
      path: string;
      additions: number;
      deletions: number;
      status?: string;
    }[];
  }>;
}

export interface CrossHostWorkerRef {
  serverId: string;
  agentId: string;
  cwd: string | null;
}

export interface CrossHostWorkerFile {
  path: string;
  additions: number;
  deletions: number;
}

export interface CrossHostWorkerResult {
  serverId: string;
  agentId: string;
  /** False when the host had no connected client; only status can be shown. */
  reachable: boolean;
  status: string;
  shortResult: string | null;
  files: CrossHostWorkerFile[];
  error: string | null;
}

/** A worker's result is a single short turn; do not wait on a stalled provider. */
export const CROSS_HOST_RESULT_TIMEOUT_MS = 1_500;

/**
 * Load one worker's merged summary: status, its short result, and the changed
 * files in its workspace. A host that is offline or a call that fails degrades
 * to a status-only row rather than failing the whole summary.
 */
export async function loadCrossHostWorkerResult(input: {
  worker: CrossHostWorkerRef;
  client: CrossHostResultClient | null;
}): Promise<CrossHostWorkerResult> {
  const { worker, client } = input;
  const base: CrossHostWorkerResult = {
    serverId: worker.serverId,
    agentId: worker.agentId,
    reachable: client !== null,
    status: "unknown",
    shortResult: null,
    files: [],
    error: null,
  };
  if (!client) return base;

  try {
    const fetched = await client.fetchAgent(worker.agentId);
    if (!fetched) {
      return { ...base, status: "missing" };
    }
    base.status = fetched.agent.status;
    base.error = fetched.agent.lastError ?? null;
  } catch (error) {
    return { ...base, status: "error", error: toMessage(error) };
  }

  try {
    const finish = await client.waitForFinish(worker.agentId, CROSS_HOST_RESULT_TIMEOUT_MS);
    if (finish.lastMessage) base.shortResult = finish.lastMessage;
    if (!base.error && finish.error) base.error = finish.error;
  } catch {
    // A result read failure leaves the status-only row intact.
  }

  if (worker.cwd) {
    try {
      const diff = await client.getCheckoutDiff(worker.cwd, { mode: "uncommitted" });
      base.files = diff.files
        .filter((file) => file.status !== "binary")
        .map((file) => ({
          path: file.path,
          additions: file.additions,
          deletions: file.deletions,
        }));
    } catch {
      // Diffs are best-effort; the status and result still render.
    }
  }

  return base;
}

/** Load every worker's summary in parallel so one slow host cannot serialize the rest. */
export async function loadCrossHostWorkerResults(input: {
  workers: readonly CrossHostWorkerRef[];
  resolveClient: (serverId: string) => CrossHostResultClient | null;
}): Promise<CrossHostWorkerResult[]> {
  return Promise.all(
    input.workers.map((worker) =>
      loadCrossHostWorkerResult({ worker, client: input.resolveClient(worker.serverId) }),
    ),
  );
}

function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
