// Stands in for who may change a skill. In Amble nobody changes a skill from these screens: a
// Bot's skill changes only when the Bot proposes it and the person decides in its learning review.
// So every skill reads as one that is not the person's to change (no owner, and an edition that
// does not own skills), and the shared screens offer no Edit, no Delete and no New skill form.

export type SkillChanger = {
  personId: string | undefined;
  edition: string | undefined;
};

const NOBODY: SkillChanger = { personId: undefined, edition: "managed" };

export async function whoChangesSkills(_sessionId: string | undefined): Promise<SkillChanger> {
  return NOBODY;
}
