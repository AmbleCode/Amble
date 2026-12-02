/** `/hatch <description>` starts the bundled hatch skill; the description is the pet's look. */
const HATCH_COMMAND = /^\s*\/hatch(?:\s+([\s\S]*))?$/u;

/**
 * The instruction an agent gets for `/hatch`. It names the skill, and says where the skill's file
 * is, so a conversation that started before the skill was installed (a provider lists its skills
 * once, when its session starts) can still follow it.
 */
export function expandHatchCommand(text: string): string | null {
  const match = HATCH_COMMAND.exec(text);
  if (!match) return null;
  const description = (match[1] ?? "").trim();
  const request = description
    ? `The pet to hatch: ${description}`
    : "The person gave no description: ask what the pet should look like before you draw anything.";
  return [
    "Hatch a new Bot pet for me with the Amble `hatch` skill.",
    "",
    request,
    "",
    "Use your own image generation tool to draw the animation rows (do not call another image service or ask for a key), then follow the skill to pack and validate the sheet and add the pet to my pet library with add_pet.",
    "If you do not have a `hatch` skill listed, read its instructions first: ~/.claude/skills/hatch/SKILL.md or ~/.agents/skills/hatch/SKILL.md (they are the same file).",
  ].join("\n");
}
