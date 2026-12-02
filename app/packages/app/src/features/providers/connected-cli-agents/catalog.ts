import type { TerminalProfile } from "@getpaseo/protocol/messages";
import type { ConnectedCliAgent } from "@getpaseo/protocol/connected-cli-agents";

export interface ProjectCliTool {
  key: string;
  name: string;
  profiles: TerminalProfile[];
  lastConnectedAt: string | null;
}

export function cliCommandKey(command: string): string {
  return (command.split(/[\\/]/u).pop() ?? command).replace(/\.(exe|cmd|bat)$/iu, "").toLowerCase();
}

/** Configured project tools only. A saved command is not proof of installation. */
export function projectCliCatalog(
  profiles: readonly TerminalProfile[],
  entries: readonly ConnectedCliAgent[],
): ProjectCliTool[] {
  const grouped = new Map<string, ProjectCliTool>();
  for (const profile of profiles) {
    const key = cliCommandKey(profile.command);
    if (!key) continue;
    const existing = grouped.get(key);
    if (existing) existing.profiles.push(profile);
    else grouped.set(key, { key, name: profile.name, profiles: [profile], lastConnectedAt: null });
  }
  for (const tool of grouped.values()) {
    tool.lastConnectedAt =
      entries
        .filter(
          (entry) =>
            entry.provider === tool.key ||
            tool.profiles.some((profile) => profile.name === entry.provider),
        )
        .map((entry) => entry.connectedAt)
        .filter((date) => Number.isFinite(Date.parse(date)))
        .sort()
        .at(-1) ?? null;
  }
  return [...grouped.values()].sort((a, b) => a.name.localeCompare(b.name));
}
