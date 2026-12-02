// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  startWorkerTerminalManager,
  type StartWorkerTerminalManagerOptions,
} from "./worker-terminal-manager.js";

export interface ConfiguredTerminalManagerOptions extends StartWorkerTerminalManagerOptions {
  getFallbackPathEntries?: () => string[];
}

/** The host starts or adopts the terminal worker asynchronously; the daemon awaits this once. */
export function createConfiguredTerminalManager(options: ConfiguredTerminalManagerOptions) {
  const { getFallbackPathEntries: _unused, ...start } = options;
  return startWorkerTerminalManager(start);
}
