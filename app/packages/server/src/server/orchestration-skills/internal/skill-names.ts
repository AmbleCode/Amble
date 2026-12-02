/** Accept saved selections and requests from hosts/clients using the old branding. */
export const RENAMED_SKILLS: Readonly<Record<string, string>> = Object.freeze({
  paseo: "amble",
  "paseo-advisor": "amble-advisor",
  "paseo-committee": "amble-committee",
  "paseo-handoff": "amble-handoff",
  "paseo-help": "amble-help",
  "paseo-plugin": "amble-plugin",
  // The Lyre-branded ids shipped between the earlier and current names (saved selections and
  // already-installed copies under ~/.claude/skills/lyre-* still carry them).
  lyre: "amble",
  "lyre-advisor": "amble-advisor",
  "lyre-committee": "amble-committee",
  "lyre-handoff": "amble-handoff",
  "lyre-help": "amble-help",
  "lyre-plugin": "amble-plugin",
});

export function currentSkillName(name: string): string {
  return Object.hasOwn(RENAMED_SKILLS, name) ? RENAMED_SKILLS[name]! : name;
}
