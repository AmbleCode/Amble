import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { scanAgentSetups } from "./scan.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await removeTempDir(root);
});

async function fixture(files: Record<string, string>): Promise<string> {
  const root = await createTempDir("amble-agent-setup-", { cleanup: "manual" });
  roots.push(root);
  for (const [path, content] of Object.entries(files)) {
    const target = join(root, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content, "utf8");
  }
  return root;
}

const SKILL = [
  "---",
  "name: team-review",
  "description: Review a change before it lands.",
  "---",
  "",
  "Read references/guide.md, then review.",
  "",
].join("\n");

describe("agent setup scan", () => {
  test("reads a Claude Code skill, never the credential file or CLAUDE.md", async () => {
    const home = await fixture({
      ".claude/CLAUDE.md": "# House style\n\n- Prefer small commits.\n",
      ".claude/.credentials.json": '{"token":"sk-do-not-read-0123456789"}',
      ".claude/skills/team-review/SKILL.md": SKILL,
      ".claude/skills/team-review/references/guide.md": "Check the diff twice.",
    });
    const result = await scanAgentSetups({ home, sources: ["claude-code"] });
    const report = result.sources[0]!;
    expect(report.found).toBe(true);
    expect(report).not.toHaveProperty("memory");
    expect(JSON.stringify(result)).not.toContain("Prefer small commits");
    expect(report.skills).toHaveLength(1);
    expect(report.skills[0]!.name).toBe("team-review");
    expect(report.skills[0]!.blockedReason).toBeNull();
    expect(report.skills[0]!.files.map((file) => file.path)).toEqual([
      "SKILL.md",
      "references/guide.md",
    ]);
    expect(JSON.stringify(result)).not.toContain("sk-do-not-read");
  });

  test("reads a Codex skill and none of its guidance or memories", async () => {
    const home = await fixture({
      ".codex/AGENTS.md": "- Use pnpm.\n",
      ".codex/memories/notes.md": "# Decisions\n\n- Node 22 is required.\n",
      ".codex/skills/codex-skill/SKILL.md": SKILL.replace("team-review", "codex-skill"),
      ".codex/skills/codex-skill/references/guide.md": "Read the diff.",
    });
    const report = (await scanAgentSetups({ home, sources: ["codex"] })).sources[0]!;
    expect(report).not.toHaveProperty("memory");
    expect(JSON.stringify(report)).not.toMatch(/Use pnpm|Node 22/u);
    expect(report.skills[0]!.source).toBe("codex");
  });

  test("reads Cursor nested skills and none of its rules", async () => {
    const home = await fixture({
      ".cursor/AGENTS.md": "Answer briefly.\n",
      ".cursor/rules/style.mdc":
        "---\ndescription: Style\nglobs: *.ts\nalwaysApply: true\n---\nUse named exports.\n",
      ".cursor/skills/shipping/land-it/SKILL.md": SKILL.replace("team-review", "land-it"),
      ".cursor/skills/shipping/land-it/references/guide.md": "Read the diff.",
    });
    const report = (await scanAgentSetups({ home, sources: ["cursor"] })).sources[0]!;
    expect(report).not.toHaveProperty("memory");
    expect(JSON.stringify(report)).not.toMatch(/Answer briefly|Use named exports/u);
    expect(report.skills[0]!.name).toBe("land-it");
    expect(report.skills[0]!.origin.path).toBe("shipping/land-it/SKILL.md");
  });

  test("never opens a memory or guidance file", async () => {
    const home = await fixture({
      ".claude/CLAUDE.md": "- remember-claude-marker\n",
      ".codex/AGENTS.md": "- remember-codex-marker\n",
      ".codex/memories/notes.md": "- remember-notes-marker\n",
      ".cursor/AGENTS.md": "- remember-cursor-marker\n",
      ".cursor/rules/style.mdc": "remember-rule-marker\n",
    });
    const result = await scanAgentSetups({
      home,
      sources: ["claude-code", "codex", "cursor"],
    });
    expect(JSON.stringify(result)).not.toContain("remember-");
    for (const report of result.sources) {
      expect(report).not.toHaveProperty("memory");
      expect(report.skills).toEqual([]);
      expect(report.skipped).toEqual([]);
    }
  });

  test("blocks skills whose referenced scripts cannot be installed", async () => {
    const home = await fixture({
      ".claude/skills/scripted/SKILL.md": [
        "---",
        "name: scripted",
        "description: Runs a script.",
        "---",
        "",
        "Run scripts/check.py first.",
      ].join("\n"),
      ".claude/skills/scripted/scripts/check.py": "print('hi')\n",
    });
    const report = (await scanAgentSetups({ home, sources: ["claude-code"] })).sources[0]!;
    expect(report.skills[0]!.blockedReason).toMatch(/cannot install|executable|references/iu);
  });

  test("blocks a skill with no frontmatter and reports an absent source", async () => {
    const home = await fixture({
      ".claude/skills/plain/SKILL.md": "Just text.",
    });
    const result = await scanAgentSetups({ home, sources: ["claude-code", "cursor"] });
    expect(result.sources[0]!.skills[0]!.blockedReason).toMatch(/frontmatter/iu);
    expect(result.sources[1]!.found).toBe(false);
    expect(result.sources[1]!.skills).toEqual([]);
  });

  test("never follows a path from the caller and ignores unknown sources", async () => {
    const home = await fixture({ ".claude/CLAUDE.md": "One rule.\n" });
    const result = await scanAgentSetups({ home, sources: ["claude-code", "cursor"] });
    expect(result.sources.map((source) => source.location)).toEqual(["~/.claude", "~/.cursor"]);
  });
});
