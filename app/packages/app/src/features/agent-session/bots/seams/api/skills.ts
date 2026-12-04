// A Bot's skills. Amble lists them through Bot knowledge with the Skills screens; until those
// screens arrive in the new layout this reads as an empty list, and a skill as not found.
import type {
  ListSkillsParams,
  Skill,
  SkillPage,
} from "../../upstream/base/mobile/src/api/generated/model";
import { ApiError } from "../errors";

export async function listSkills(
  _organizationId: string,
  _params?: ListSkillsParams,
): Promise<SkillPage> {
  return { skills: [], nextCursor: null };
}

export async function getSkill(_organizationId: string, skillId: string): Promise<Skill> {
  throw new ApiError(`There is no skill ${skillId}.`, 404, "SKILL_NOT_FOUND");
}
