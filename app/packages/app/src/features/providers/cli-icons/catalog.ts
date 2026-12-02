import type { TerminalProfile } from "@getpaseo/protocol/messages";
import { KNOWN_PROVIDER_ICON_NAMES } from "@getpaseo/protocol/provider-icon-names";
import { ACP_PROVIDER_CATALOG } from "@/data/acp-provider-catalog";

const COMMAND_ICON_ALIASES = new Map<string, string>([
  ...KNOWN_PROVIDER_ICON_NAMES.map((name): [string, string] => [name, name]),
  ...ACP_PROVIDER_CATALOG.filter(
    (entry) => entry.iconSvg && !["npx", "uvx"].includes(entry.command[0]),
  ).map((entry): [string, string] => [entry.command[0].toLowerCase(), entry.id]),
  ["amp", "amp-acp"],
  ["aider", "aider"],
  ["blender", "blender"],
  ["cursor-agent", "cursor"],
  ["droid", "factory-droid"],
  ["gh", "github"],
  ["qwen", "qwen-code"],
  ["unity", "unity"],
  ["vibe", "mistral-vibe"],
]);

/** Identify the saved executable, without guessing from labels or shell arguments. */
export function getCliCommandIcon(command: string): string | undefined {
  const basename = (command.split(/[\\/]/u).pop() ?? command)
    .replace(/\.(exe|cmd|bat|com|ps1)$/iu, "")
    .toLowerCase();
  return COMMAND_ICON_ALIASES.get(basename);
}

/** A saved override wins; recognizing a mark never rewrites the profile. */
export function getTerminalProfileIcon(profile: TerminalProfile): string | undefined {
  return profile.icon ?? getCliCommandIcon(profile.command);
}
