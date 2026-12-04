// A Bot's skills. Amble lists them through Bot knowledge with the Skills screens; until those
// screens arrive in the new layout this reads as an empty list, and a skill as not found.
import type {
  ListSkillsParams,
  Skill,
  SkillPage,
} from "../../upstream/base/mobile/src/api/generated/model";
import { ApiError, declined } from "../errors";

export async function listSkills(
  _organizationId: string,
  _params?: ListSkillsParams,
): Promise<SkillPage> {
  return { skills: [], nextCursor: null };
}

export async function getSkill(_organizationId: string, skillId: string): Promise<Skill> {
  throw new ApiError(`There is no skill ${skillId}.`, 404, "SKILL_NOT_FOUND");
}

// A Bot's skills change only through its learning proposals, which the person reviews; they are
// never written or deleted directly.
export const replaceSkill = declined("Writing a skill directly");
export const deleteSkill = declined("Deleting a skill directly");
export const replaceSkillTeamGrants = declined("Sharing a skill with a team");
