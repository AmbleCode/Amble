/**
 * Optional prompt nudge. Off by default and owner-enabled (`SkillAuthoringService.setNudgesEnabled`).
 * It only suggests that the agent propose a skill; the proposal still needs owner approval.
 */
export const SKILL_PROPOSAL_NUDGE = [
  "Skill proposals (optional): if this task involved a multi-step workflow worth repeating, a dead end you recovered from, or a correction from the user, you may propose a reusable skill.",
  "Prefer propose_skill_patch to improve an existing skill; use propose_skill_create only when none fits.",
  "A proposal is only queued for the owner to review. Do not tell the user a skill was saved or installed.",
  "Do not include secrets, credentials or personal data in a proposal.",
].join("\n");

export async function skillProposalNudge(
  isEnabled: () => Promise<boolean>,
): Promise<string | null> {
  try {
    return (await isEnabled()) === true ? SKILL_PROPOSAL_NUDGE : null;
  } catch {
    return null; // an unreadable setting is "off"
  }
}
