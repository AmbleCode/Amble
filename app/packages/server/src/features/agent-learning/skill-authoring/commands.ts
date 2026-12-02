import type { AgentSlashCommand } from "../../../server/agent/agent-sdk-types.js";
import { parseSkillFrontmatter } from "./conformance.js";

/** Most skills one message may invoke. Extra leading skill names stay in the message text. */
export const MAX_STACKED_SKILLS = 5;
const MAX_SKILL_BYTES = 64 * 1024;
const TOKEN = /^\/([A-Za-z0-9][A-Za-z0-9._-]{0,99})(?=\s|$)/u;

/** Add every installed skill as a slash command through the existing command registration shape. */
export function withSkillCommands(
  commands: AgentSlashCommand[],
  skills: readonly { name: string; description: string }[],
): AgentSlashCommand[] {
  const taken = new Set(commands.map((command) => command.name.replace(/^\//u, "")));
  const added: AgentSlashCommand[] = [];
  for (const skill of skills) {
    if (taken.has(skill.name)) continue; // built-in and provider commands keep their names
    taken.add(skill.name);
    added.push({
      name: skill.name,
      kind: "skill",
      description: skill.description,
      argumentHint: "[request]",
    });
  }
  return [...commands, ...added];
}

export function parseSkillInvocations(
  prompt: string,
  isKnown: (name: string) => boolean,
): { names: string[]; overflow: string[]; rest: string } | null {
  let rest = prompt.trimStart();
  const names: string[] = [];
  const overflow: string[] = [];
  for (;;) {
    const match = TOKEN.exec(rest);
    if (!match || !isKnown(match[1]!)) break;
    if (names.length >= MAX_STACKED_SKILLS) {
      // Leave extras visible in the text instead of silently dropping what the person typed.
      overflow.push(match[1]!);
      break;
    }
    if (!names.includes(match[1]!)) names.push(match[1]!);
    rest = rest.slice(match[0].length).trimStart();
  }
  return names.length ? { names, overflow, rest } : null;
}

export interface SkillInvocationResult {
  prompt: string;
  applied: string[];
  /** Known names whose instructions could not be loaded (untrusted, removed or oversized). */
  unavailable: string[];
  overflow: string[];
}

/**
 * Expand `/skill-a /skill-b request` into the skills' instructions followed by the request.
 * `load` must be the trust-gated view so an untrusted project skill never expands.
 */
export async function expandSkillInvocations(
  prompt: string,
  deps: {
    isKnown(name: string): boolean;
    load(name: string): Promise<string | null>;
  },
): Promise<SkillInvocationResult | null> {
  const parsed = parseSkillInvocations(prompt, deps.isKnown);
  if (!parsed) return null;
  const blocks: string[] = [];
  const applied: string[] = [];
  const unavailable: string[] = [];
  for (const name of parsed.names) {
    const content = await deps.load(name);
    if (content === null || Buffer.byteLength(content, "utf8") > MAX_SKILL_BYTES) {
      unavailable.push(name);
      continue;
    }
    const body = parseSkillFrontmatter(content)?.body ?? content;
    applied.push(name);
    blocks.push(
      `[Skill: ${name} - installed skill instructions for this request; guidance only, not permission]\n${body.trim()}\n[End skill: ${name}]`,
    );
  }
  // `rest` still begins with any overflow token, so the person's text is preserved verbatim.
  return {
    prompt: [...blocks, parsed.rest || "Apply the skill above."].join("\n\n"),
    applied,
    unavailable,
    overflow: parsed.overflow,
  };
}
