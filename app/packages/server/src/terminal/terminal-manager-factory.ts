// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { createInProcessDaemonTerminalManager } from "./in-process-terminal-manager.js";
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
export function createConfiguredTerminalManager(options: ConfiguredTerminalManagerOptions) {
  const { getFallbackPathEntries: _unused, terminalSurvival, ...start } = options;
  if (terminalSurvival === false) {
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
