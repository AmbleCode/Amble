// A Bot's skills, as the host's Bot knowledge lists them. Amble keeps skills with each Bot's
// newest bound chat's agent; this lists every Bot's, one entry per skill with the Bots that offer
// it. Reading one asks the host for its text.
//
// SKILLS ARE READ HERE AND THEIR TEXT IS NEVER WRITTEN. Which skills a Bot may use is a separate
// switch the computer keeps (see bot-grants.ts). A skill changes what a Bot does, so it changes only when
// a Bot proposes it and the person decides (the learning review in Bot knowledge, then the skill
// catalog's own reviewed apply). Every write a shared screen can ask for is refused below, and
// nothing in this module sends a request that changes a skill, a proposal or a memory.
import type { BotKnowledgeSkill } from "@getpaseo/protocol/bot-knowledge";
import { maskForDisplay } from "../../check-ins/model";
import type {
  ListSkillsParams,
  Skill,
  SkillPage,
} from "../../upstream/base/mobile/src/api/generated/model";
import { ApiError, declined } from "../errors";
import { askHost, currentSeamHost, requireHost, type SeamHost } from "../host";
import { hostFeature } from "../principal";
import { boundAgentOf, page, readBotsDocument } from "./shared";
import { keepAsWritten } from "../../kit/strings/own-words";

/** One skill as a screen addresses it: its id, with its project when it belongs to one. */
export function skillKey(skill: Pick<BotKnowledgeSkill, "id" | "projectId">): string {
  return skill.projectId ? `${skill.projectId}:${skill.id}` : skill.id;
}

interface FoundSkill {
  skill: BotKnowledgeSkill;
  /** Bots that offer it, with the agent each one's skills were read from. */
  bots: { botId: string; agentId: string }[];
}

/**
 * Every skill the Bots offer. A Bot whose skills cannot be read (no chat yet, a computer that
 * does not keep skills, a refusal) offers none here; one Bot never hides another's.
 */
async function everySkill(host: SeamHost): Promise<FoundSkill[]> {
  if (!hostFeature("botKnowledge")) return [];
  const { document } = await readBotsDocument(host);
  const found = new Map<string, FoundSkill>();
  for (const bot of document.bots) {
    const agentId = boundAgentOf(document, bot.id);
    if (!agentId) continue;
    let skills: readonly BotKnowledgeSkill[] = [];
    try {
      const result = await askHost(
        (client) => client.botKnowledge({ action: "list_skills", agentId }),
        host,
      );
      if (result.type === "skills") skills = result.skills;
    } catch {
      continue;
    }
    for (const skill of skills) {
      const key = skillKey(skill);
      const entry = found.get(key);
      if (entry) entry.bots.push({ botId: bot.id, agentId });
      else found.set(key, { skill, bots: [{ botId: bot.id, agentId }] });
    }
  }
  return [...found.values()];
}

function skillOf(found: FoundSkill, instructions = ""): Skill {
  keepAsWritten(maskForDisplay(found.skill.name || found.skill.id), maskForDisplay(instructions));
  return {
    slug: skillKey(found.skill),
    title: maskForDisplay(found.skill.name || found.skill.id),
    summary: "",
    instructions: maskForDisplay(instructions),
    tools: [],
    // No owner: nobody here may change it, so the screens offer no edit or delete.
    ownerId: null,
    botIds: found.bots.map((bot) => bot.botId),
    usableOnYourBots: false,
  };
}

/** Every skill the Bots offer, named by what the host calls it. None with no computer to ask. */
export async function listSkills(
  _organizationId: string,
  params?: ListSkillsParams,
): Promise<SkillPage> {
  const host = currentSeamHost();
  if (!host) return { skills: [], nextCursor: null };
  const skills = (await everySkill(host))
    .map((found) => skillOf(found))
    .sort((a, b) => a.title.localeCompare(b.title));
  const { items, nextCursor } = page(skills, params);
  return { skills: items, nextCursor };
}

/** One skill with its instructions, as the host reads them. */
export async function getSkill(_organizationId: string, skillId: string): Promise<Skill> {
  const host = requireHost();
  const found = (await everySkill(host)).find((row) => skillKey(row.skill) === skillId);
  const first = found?.bots[0];
  if (!found || !first) {
    throw new ApiError(`There is no skill ${skillId}.`, 404, "SKILL_NOT_FOUND");
  }
  const result = await askHost(
    (client) =>
      client.botKnowledge({
        action: "read_skill",
        agentId: first.agentId,
        skillId: found.skill.id,
        ...(found.skill.projectId ? { projectId: found.skill.projectId } : {}),
      }),
    host,
  );
  if (result.type !== "skill") {
    throw new ApiError("This skill could not be read.", 409, "SKILL_UNREADABLE");
  }
  return skillOf(found, result.skill.content);
}

// A Bot's skills change only through its learning proposals, which the person reviews; they are
// never written or deleted directly (direct writes are a separate, reviewed change).
export const replaceSkill = declined("Writing a skill directly");
export const deleteSkill = declined("Deleting a skill directly");
export const replaceSkillTeamGrants = declined("Sharing a skill with a team");
