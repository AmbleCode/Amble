// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import path from "node:path";

/**
 * Recognizes the native Grok Build CLI ACP launch (`grok agent ... stdio`,
 * optionally with documented agent flags before the mode). Wrappers, scripts
 * and npx shims are not qualified for Grok's documented session `_meta.rules`
 * channel.
 */
export function isGrokAcpCommand(command: readonly string[]): boolean {
  const binary = path.win32.basename(command[0] ?? "").toLowerCase();
  if (binary !== "grok" && binary !== "grok.exe") return false;
  const args = command.slice(1).map((arg) => arg.toLowerCase());
  const agentIndex = args.indexOf("agent");
  return agentIndex >= 0 && args.slice(agentIndex + 1).includes("stdio");
}
