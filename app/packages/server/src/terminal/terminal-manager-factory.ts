// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  startWorkerTerminalManager,
  type StartWorkerTerminalManagerOptions,
} from "./worker-terminal-manager.js";

export interface ConfiguredTerminalManagerOptions extends StartWorkerTerminalManagerOptions {
  getFallbackPathEntries?: () => string[];
  /** Absent means on; false runs terminals in-process and closes them on every stop. */
  terminalSurvival?: boolean;
}

/** The host starts or adopts the terminal worker asynchronously; the daemon awaits this once. */
export async function createConfiguredTerminalManager(options: ConfiguredTerminalManagerOptions) {
  const { getFallbackPathEntries: _unused, terminalSurvival, ...start } = options;
  if (terminalSurvival === false) {
    // Loaded only when survival is off: it pulls in node-pty, which the daemon otherwise leaves
    // to the terminal worker (an upgrade may replace node-pty while the daemon starts).
    const { createInProcessDaemonTerminalManager } =
      await import("./in-process-terminal-manager.js");
    return createInProcessDaemonTerminalManager({
      paseoHome: start.paseoHome,
      logger: start.logger,
      ...(start.getTerminalActivityUrl
        ? { getTerminalActivityUrl: start.getTerminalActivityUrl }
        : {}),
    });
  }
  return startWorkerTerminalManager(start);
}
