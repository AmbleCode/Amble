/**
 * File tools are the baseline. Terminal controls require the execution host's
 * explicit `remoteModelTerminalTools` feature advertisement.
 */

type RemoteAgentAbility = "read" | "edit" | "create";

/** Mirrors the tool definitions the execution host hands a remote model. */
export const REMOTE_AGENT_TOOLS: readonly { name: string; ability: RemoteAgentAbility }[] = [
  { name: "read_file", ability: "read" },
  { name: "list_files", ability: "read" },
  { name: "grep", ability: "read" },
  { name: "edit_file", ability: "edit" },
  { name: "write_file", ability: "create" },
];

function joinWithAnd(items: readonly string[]): string {
  if (items.length < 2) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** The one capability line shown above the in-use list. */
export function describeRemoteAgentTools(terminalToolsAvailable = false): string {
  const abilities: string[] = [];
  for (const tool of REMOTE_AGENT_TOOLS) {
    if (!abilities.includes(tool.ability)) abilities.push(tool.ability);
  }
  const files = `${joinWithAnd(abilities)} files`;
  return terminalToolsAvailable
    ? `These agents can ${files} and control their own terminal sessions in this project.`
    : `These agents can ${files} in this project. Terminal commands aren't available.`;
}
