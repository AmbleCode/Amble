export {
  DEFAULT_SANDBOX_TOOLS_CONFIG,
  SANDBOX_TOOLS_FILE,
  SandboxToolsConfigSchema,
  readSandboxToolsConfig,
  saveSandboxToolsConfig,
  type SandboxToolsConfig,
} from "./config.js";
export { sandboxScopeKey, shouldSandbox, type SandboxSessionInfo } from "./decision.js";
export {
  SANDBOXED_FILE_TOOLS,
  createSandboxToolsHost,
  type SandboxToolsHost,
  type SandboxedSessionTools,
} from "./host.js";
export { SandboxManager, SandboxUnavailableError, buildSandboxContainerSpec } from "./manager.js";

import { resolveAmbleHome } from "../../../server/amble-home.js";
import { createSandboxToolsHost, type SandboxToolsHost } from "./host.js";

let defaultHost: SandboxToolsHost | undefined;

/** The host used by the daemon: reads `sandbox-tools.json` from this computer's Amble home. */
export function getDefaultSandboxToolsHost(): SandboxToolsHost {
  defaultHost ??= createSandboxToolsHost({ home: resolveAmbleHome() });
  return defaultHost;
}
