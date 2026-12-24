/** Accept saved selections and requests from hosts/clients using the old branding. */
export const RENAMED_SKILLS: Readonly<Record<string, string>> = Object.freeze({
  amble: "amble",
  "amble-advisor": "amble-advisor",
  "amble-committee": "amble-committee",
  "amble-handoff": "amble-handoff",
  "amble-help": "amble-help",
  "amble-plugin": "amble-plugin",
});

export function currentSkillName(name: string): string {
  return Object.hasOwn(RENAMED_SKILLS, name) ? RENAMED_SKILLS[name]! : name;
}
