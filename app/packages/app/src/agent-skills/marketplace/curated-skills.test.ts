import { describe, expect, test } from "vitest";
import { CURATED_SKILL_CATEGORIES, CURATED_SKILLS, curatedSkillSeed } from "./curated-skills";

const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const FORBIDDEN_REFERENCE = /(?:^|\s|`|\])(?:references|scripts|assets)\//u;
const FORBIDDEN_LINE = /^(?:#!)|^\s*["']?(?:hooks|allowed-tools)["']?\s*:/imu;
/** Matches the setup-import secret guard closely enough to catch accidental prose. */
const SECRET =
  /(?:api[_-]?key|access[_-]?token|secret|password|authorization)\s*["']?\s*[:=]\s*["']?(?!\$\{|<)/iu;

function frontmatter(text: string): Record<string, string> {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u.exec(text);
  if (!match) return {};
  return Object.fromEntries(
    match[1]!
      .split(/\r?\n/u)
      .map((line) => /^([A-Za-z][A-Za-z0-9_-]*):\s*(.*)$/u.exec(line))
      .filter((entry): entry is RegExpExecArray => entry !== null)
      .map((entry) => [entry[1]!, entry[2]!.trim()]),
  );
}

describe("curated skill marketplace", () => {
  test("ids are unique and valid import namespaces", () => {
    const ids = CURATED_SKILLS.map((skill) => skill.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(NAME);
  });

  test("every entry ships a conformant SKILL.md for its namespace", () => {
    for (const skill of CURATED_SKILLS) {
      const fields = frontmatter(skill.text);
      expect(fields.name, skill.id).toBe(skill.id);
      expect(fields.description, skill.id).toBeTruthy();
      expect(fields.description!.length, skill.id).toBeLessThanOrEqual(1024);
      const body = skill.text.replace(/^---[\s\S]*?\n---\r?\n/u, "").trim();
      expect(body.length, skill.id).toBeGreaterThan(0);
      expect(skill.text, skill.id).not.toMatch(FORBIDDEN_REFERENCE);
      expect(skill.text, skill.id).not.toMatch(FORBIDDEN_LINE);
      expect(skill.text, skill.id).not.toMatch(SECRET);
      expect(Buffer.byteLength(skill.text), skill.id).toBeLessThanOrEqual(128 * 1024);
    }
  });

  test("each SKILL.md carries the source shown in the marketplace", () => {
    for (const skill of CURATED_SKILLS) {
      expect(skill.text, skill.id).toContain(`Source: ${skill.source}`);
      expect(skill.text, skill.id).toContain("Not copied from a named upstream repository");
      expect(skill.text, skill.id).toContain("Review and edit this file for the project");
    }
  });

  test("metadata is present and categories are known", () => {
    for (const skill of CURATED_SKILLS) {
      expect(skill.title.trim(), skill.id).not.toBe("");
      expect(skill.summary.trim(), skill.id).not.toBe("");
      expect(skill.source.trim(), skill.id).not.toBe("");
      expect(skill.source.length, skill.id).toBeLessThanOrEqual(240);
      expect(skill.source, skill.id).not.toMatch(/[\n\r]/u);
      expect(CURATED_SKILL_CATEGORIES, skill.id).toContain(skill.category);
      expect(skill.highlights.length, skill.id).toBeGreaterThanOrEqual(2);
      expect(skill.highlights.length, skill.id).toBeLessThanOrEqual(4);
      expect(new Set(skill.highlights).size, skill.id).toBe(skill.highlights.length);
      for (const highlight of skill.highlights) {
        expect(highlight.trim(), skill.id).not.toBe("");
        expect(highlight.length, skill.id).toBeLessThanOrEqual(120);
        expect(highlight, skill.id).not.toMatch(/[\n\r]/u);
      }
    }
    for (const category of CURATED_SKILL_CATEGORIES) {
      expect(
        CURATED_SKILLS.some((skill) => skill.category === category),
        category,
      ).toBe(true);
    }
  });

  test("seeds the reviewed import without claiming executable trust", () => {
    const seed = curatedSkillSeed(CURATED_SKILLS[0]!);
    expect(seed).toMatchObject({
      kind: "skill",
      target: "agents",
      targets: ["agents", "claude"],
      namespace: CURATED_SKILLS[0]!.id,
      companions: "[]",
    });
    expect(seed.text).toBe(CURATED_SKILLS[0]!.text);
  });
});
