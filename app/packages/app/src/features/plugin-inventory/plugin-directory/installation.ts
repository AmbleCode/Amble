import type { PluginListItem } from "@getpaseo/protocol/messages";
import { parsePluginSourceReference } from "@getpaseo/protocol/plugin-source-reference";
import type { PluginDirectoryEntry } from "./model";

function githubRepository(remote: string): string | null {
  const scp = /^git@github\.com:([^/]+\/[^/]+?)(?:\.git)?\/?$/i.exec(remote);
  if (scp) return scp[1]!.toLowerCase();
  try {
    const url = new URL(remote);
    if (
      url.hostname !== "github.com" ||
      !["https:", "http:", "ssh:", "git:"].includes(url.protocol)
    )
      return null;
    const match = /^\/([^/]+\/[^/]+?)(?:\.git)?\/?$/.exec(url.pathname);
    return match?.[1]?.toLowerCase() ?? null;
  } catch {
    return null;
  }
}

/** Source identity, rather than a possibly shared manifest ID, owns installation. */
export function installedDirectoryIds(
  entries: readonly PluginDirectoryEntry[],
  plugins: readonly PluginListItem[],
): string[] {
  return entries
    .filter((entry) => {
      const source = entry.installInput.source;
      if (source.startsWith("npm:")) {
        const packageName = source.slice(4, source.lastIndexOf("@"));
        return plugins.some((plugin) => {
          const identity = plugin.installation?.identity;
          return identity?.kind === "npm"
            ? identity.packageName === packageName && identity.pluginPath === "."
            : !identity && plugin.npm?.packageName === packageName;
        });
      }
      const reference = parsePluginSourceReference(source);
      const repository = reference.source.replace(/^github:/, "").toLowerCase();
      return plugins.some((plugin) => {
        const identity = plugin.installation?.identity;
        return (
          identity?.kind === "git" &&
          githubRepository(identity.remote) === repository &&
          identity.pluginPath === (reference.pluginPath ?? ".")
        );
      });
    })
    .map((entry) => entry.id);
}

export function directoryInstallationUnavailable(input: {
  native: boolean;
  connected: boolean;
  supported: boolean;
  sourceSupported: boolean;
  pluginsEnabled: boolean;
}): string | null {
  if (input.native) return "Install community plugins from Amble on desktop or web.";
  if (!input.connected) return "Connect to this computer before installing a plugin.";
  if (!input.supported || !input.sourceSupported)
    return "Update this computer's Amble host to install community plugins.";
  if (!input.pluginsEnabled) return "Enable plugins above before installing on this computer.";
  return null;
}

/** Confirmation never grants a newer host selection or a revoked connection authority. */
export async function runDirectoryInstallation<T>(
  entry: PluginDirectoryEntry,
  operations: {
    isCurrent(): boolean;
    confirm(): Promise<boolean>;
    install(input: PluginDirectoryEntry["installInput"]): Promise<T>;
  },
): Promise<T | null> {
  if (entry.verification.status === "static-check-failed" || !operations.isCurrent()) return null;
  if (!(await operations.confirm()) || !operations.isCurrent()) return null;
  return operations.install(entry.installInput);
}
