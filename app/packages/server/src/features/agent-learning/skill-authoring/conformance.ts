import { SKILL_AUTHORING_LIMITS } from "./contracts.js";

/**
 * agentskills.io SKILL.md conformance. Pure and additive: it reports problems for a candidate
 * package and is never applied to skills that are already installed.
 */
export interface ConformanceIssue {
  code: string;
  message: string;
}
export interface ConformanceResult {
  valid: boolean;
  errors: ConformanceIssue[];
  warnings: ConformanceIssue[];
  name?: string;
  description?: string;
}

const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const MAX_NAME = 64;
const MAX_DESCRIPTION = 1024;
const MAX_COMPATIBILITY = 500;
const SOFT_BODY_LINES = 500;
const REFERENCE_DIRS = new Set(["references", "scripts", "assets"]);

export function parseSkillFrontmatter(content: string): {
  fields: Record<string, string>;
  body: string;
} | null {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/u.exec(content);
  if (!match) return null;
  const fields: Record<string, string> = {};
  for (const line of match[1]!.split(/\r?\n/u)) {
    const entry = /^([A-Za-z][A-Za-z0-9_-]*):\s*(.*)$/u.exec(line);
    if (entry) fields[entry[1]!] = entry[2]!.trim().replace(/^(["'])([\s\S]*)\1$/u, "$2");
  }
  return { fields, body: match[2]! };
}

/** Relative file links the body points at, e.g. `references/guide.md`. */
export function skillReferencePaths(body: string): string[] {
  const found = new Set<string>();
  for (const match of body.matchAll(
    /(?:\]\(|`|\s)((?:references|scripts|assets)\/[A-Za-z0-9._/-]+)/gu,
  ))
    found.add(match[1]!.replace(/[.,;:]+$/u, ""));
  return [...found];
}

function checkReferences(
  body: string,
  companionPaths: readonly string[] | undefined,
  errors: ConformanceIssue[],
): void {
  const companions = new Set((companionPaths ?? []).map((path) => path.toLowerCase()));
  for (const reference of skillReferencePaths(body)) {
    const parts = reference.split("/");
    if (parts.includes("..") || parts.length > 4 || !REFERENCE_DIRS.has(parts[0]!))
      errors.push({
        code: "REFERENCE_INVALID",
        message: `Reference ${reference} must stay inside the skill's references, scripts or assets folder.`,
      });
    else if (companionPaths && !companions.has(reference.toLowerCase()))
      errors.push({
        code: "REFERENCE_MISSING",
        message: `Referenced file ${reference} is not part of the package.`,
      });
  }
}

export function validateSkillConformance(input: {
  /** Expected directory/skill name. Omit when only the shape matters. */
  directoryName?: string;
  content: string;
  /** Companion paths relative to the skill folder; when given, references must resolve to them. */
  companions?: readonly string[];
}): ConformanceResult {
  const errors: ConformanceIssue[] = [];
  const warnings: ConformanceIssue[] = [];
  const add = (list: ConformanceIssue[], code: string, message: string) =>
    list.push({ code, message });
  if (Buffer.byteLength(input.content, "utf8") > SKILL_AUTHORING_LIMITS.content)
    add(errors, "SKILL_TOO_LARGE", "SKILL.md exceeds 128 KiB.");
  const parsed = parseSkillFrontmatter(input.content);
  if (!parsed) {
    add(errors, "FRONTMATTER_MISSING", "SKILL.md must start with a YAML frontmatter block.");
    return { valid: false, errors, warnings };
  }
  const { fields, body } = parsed;
  const name = fields.name;
  const description = fields.description;
  if (!name) add(errors, "NAME_MISSING", "Frontmatter needs a name.");
  else {
    if (name.length > MAX_NAME || !NAME.test(name))
      add(
        errors,
        "NAME_INVALID",
        "Name must be 1-64 lowercase letters, digits and single hyphens.",
      );
    if (input.directoryName !== undefined && name !== input.directoryName)
      add(errors, "NAME_MISMATCH", "Name must match the skill folder name.");
  }
  if (!description) add(errors, "DESCRIPTION_MISSING", "Frontmatter needs a description.");
  else if (description.length > MAX_DESCRIPTION)
    add(errors, "DESCRIPTION_TOO_LONG", "Description is longer than 1024 characters.");
  if (fields.compatibility && fields.compatibility.length > MAX_COMPATIBILITY)
    add(errors, "COMPATIBILITY_TOO_LONG", "Compatibility is longer than 500 characters.");
  if (!body.trim()) add(errors, "BODY_EMPTY", "SKILL.md needs instructions after the frontmatter.");
  if (body.split(/\r?\n/u).length > SOFT_BODY_LINES)
    add(warnings, "BODY_LONG", "Keep SKILL.md under 500 lines and move detail into references/.");
  checkReferences(body, input.companions, errors);
  return { valid: errors.length === 0, errors, warnings, name, description };
}
