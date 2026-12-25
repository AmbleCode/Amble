/**
 * Saved selections and requests that name a skill by an earlier id. Amble no longer renames
 * skills, so the map is empty and every name stands for itself.
 */
export const RENAMED_SKILLS: Readonly<Record<string, string>> = Object.freeze({});

export function currentSkillName(name: string): string {
  return Object.hasOwn(RENAMED_SKILLS, name) ? RENAMED_SKILLS[name]! : name;
}
