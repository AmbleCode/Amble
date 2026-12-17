// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { Logger } from "pino";
import { reapTerminalWorkers } from "./terminal-worker-reaper.js";
import { createTerminalManager } from "./terminal-manager.js";
import type { DaemonTerminalManager } from "./worker-terminal-manager.js";

/**
 * The off-switch for terminal survival: terminals run inside the daemon and die with it, the
 * way every terminal did before the detached worker. Workers left by an earlier run are closed
 * first, so turning survival off never leaves a worker (or its programs) running unattended.
 */
export async function createInProcessDaemonTerminalManager(input: {
  paseoHome: string;
  logger?: Logger;
  getTerminalActivityUrl?: () => string | null;
}): Promise<DaemonTerminalManager> {
  const logger = input.logger?.child({ module: "terminal-in-process" });
  try {
    const result = await reapTerminalWorkers({
      paseoHome: input.paseoHome,
      gracefulMs: 0,
      log: (message, fields) => logger?.info(fields, message),
    });
    if (result.records > 0) {
      logger?.info(result, "Closed terminal workers while terminal survival is off");
    }
  } catch (error) {
    logger?.warn(
      { err: error },
      "Could not confirm every earlier terminal worker closed while terminal survival is off",
    );
  }
  const local = createTerminalManager(
    input.getTerminalActivityUrl ? { getTerminalActivityUrl: input.getTerminalActivityUrl } : {},
  );
  let closePromise: Promise<void> | null = null;
  const closeTerminals = (): Promise<void> => {
    closePromise ??= local.killAllAndWait();
    return closePromise;
  };
  return {
    ...local,
    getUnavailableError: () => null,
    async adoptTerminals() {
      return 0;
    },
    closeTerminals,
    async detach() {
      // Survival is off: a stop or restart always closes these terminals.
      await closeTerminals();
    },
    killAll() {
      void closeTerminals().catch(() => {
        // The synchronous interface cannot report it; closeTerminals() callers see the error.
      });
    },
  };
}
