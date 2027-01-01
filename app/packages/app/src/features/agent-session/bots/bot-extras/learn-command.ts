// `/learn` in a Bot chat. Adapted from paseo-bots (MIT, Copyright (c) 2026 Ondrej Rehacek,
// github.com/oliexe/paseo-bots, commit cb48d0c, client/learn-command.ts and shared/skills.ts; full
// notice: legal/licenses/paseo-bots-MIT.txt). Modified by Amble: the result is a pending proposal
// in Amble's own skill review.
const LEARN_COMMAND = /^\s*\/learn(?:\s+([\s\S]*))?$/u;

/**
 * The instruction a Bot gets for `/learn`. It only asks for a proposal: nothing is saved, turned on
 * or run until the person approves it in the Bot's Skills.
 */
export function expandLearnCommand(text: string): string | null {
  const match = LEARN_COMMAND.exec(text);
  if (!match) return null;
  const focus = (match[1] ?? "").trim();
  return [
    "Turn what we just did into a skill for next time.",
    ...(focus ? ["", `Focus on: ${focus}`] : []),
    "",
    "Write a short skill: when to use it, the steps that worked, and the mistakes to avoid. Leave out names, addresses, keys and anything only true of today.",
    "Propose it with the tool you have for proposing a skill (propose_bot_learning or propose_skill_create) so I can review it. Do not save, install or run it yourself. If nothing here is worth keeping, say so instead.",
  ].join("\n");
}

/** The Bot chat's `/` menu, with `/learn` added unless the provider already lists one. */
export function withLearnCommand<
  Command extends { name: string; description: string; argumentHint: string },
>(commands: Command[], description: string): (Command | LearnCommandEntry)[] {
  if (commands.some((command) => command.name === "learn")) return commands;
  return [...commands, { name: "learn", description, argumentHint: "" }];
}

interface LearnCommandEntry {
  name: string;
  description: string;
  argumentHint: string;
}
