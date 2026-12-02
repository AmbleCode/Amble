import path from "node:path";
import { createPackagedReplayRuntime } from "./packaged-adapters.js";
import { loadServerReplayFacade, loadServerDaemonWorkerFacade } from "./public-contracts.js";
import { admitReplayParentNode, currentReplayParentNodeFacts } from "./parent-node.js";

/** Runs only as the supervisor's fixed Node-mode worker, never Electron main. */
export async function runDesktopReplayDaemonWorker(): Promise<void> {
  const parentFacts = currentReplayParentNodeFacts();
  admitReplayParentNode(parentFacts);
  const facade = await loadServerReplayFacade();
  const worker = await loadServerDaemonWorkerFacade();
  const lifetime = new AbortController();
  const runtime = createPackagedReplayRuntime(facade, { signal: lifetime.signal, parentFacts });
  try {
    // Server worker/bootstrap owns normal shutdown, bootstrap-failure cleanup and
    // disposal of the injected daemon-wide runtime. No duplicate signal listener.
    await worker.runDaemonWorker({ gitReplayRuntime: runtime });
  } catch (error) {
    lifetime.abort();
    await runtime.dispose();
    throw error;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  void runDesktopReplayDaemonWorker().catch((error: unknown) => {
    // The server worker owns logging for unrelated startup failures. Do not
    // relabel those failures as replay unavailability.
    if (error instanceof Error && /^GIT_TOOLS_[A-Z_]+$/.test(error.message)) {
      process.stderr.write(`${error.message}\n`);
    }
    process.exitCode = 1;
  });
}
