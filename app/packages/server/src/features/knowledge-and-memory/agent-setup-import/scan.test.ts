import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { extractMarkdownEntries, scanAgentSetups, stripFrontmatter } from "./scan.js";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

async function fixture(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "amble-agent-setup-"));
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

describe("markdown extraction", () => {
  test("keeps headings as context, splits bullets, skips code and tables", () => {
    const entries = extractMarkdownEntries(
      [
        "# Project",
        "",
        "Intro paragraph.",
        "",
        "## Rules",
        "",
        "- Run the tests.",
        "- Do not land red.",
        "",
        "```",
        "ignored code",
        "```",
        "",
        "| a | b |",
        "| - | - |",
        "",
        "Final paragraph.",
      ].join("\n"),
    );
    expect(entries.map((entry) => entry.text)).toEqual([
      "Project: Intro paragraph.",
      "Project > Rules: Run the tests.",
      "Project > Rules: Do not land red.",
      "Project > Rules: Final paragraph.",
    ]);
    expect(entries[3]!.heading).toBe("Rules");
  });

  test("drops a Cursor rule frontmatter block", () => {
    expect(stripFrontmatter("---\ndescription: x\nalwaysApply: true\n---\nRule body.")).toBe(
      "Rule body.",
    );
  });
});

describe("agent setup scan", () => {
  test("reads Claude Code memory and a skill, never the credential file", async () => {
    const home = await fixture({
      ".claude/CLAUDE.md": "# House style\n\n- Prefer small commits.\n",
      ".claude/.credentials.json": '{"token":"sk-do-not-read-0123456789"}',
      ".claude/skills/team-review/SKILL.md": SKILL,
      ".claude/skills/team-review/references/guide.md": "Check the diff twice.",
    });
    const result = await scanAgentSetups({ home, sources: ["claude-code"] });
    const report = result.sources[0]!;
    expect(report.found).toBe(true);
    expect(report.memory.map((entry) => entry.title)).toEqual(["House style"]);
    expect(report.memory[0]!.text).toContain("Prefer small commits.");
    expect(report.memory[0]!.text).toContain("Imported from Claude Code (CLAUDE.md).");
    expect(report.skills).toHaveLength(1);
    expect(report.skills[0]!.name).toBe("team-review");
    expect(report.skills[0]!.blockedReason).toBeNull();
    expect(report.skills[0]!.files.map((file) => file.path)).toEqual([
      "SKILL.md",
      "references/guide.md",
    ]);
    expect(JSON.stringify(result)).not.toContain("sk-do-not-read");
  });

  test("reads Codex guidance and memories", async () => {
    const home = await fixture({
      ".codex/AGENTS.md": "- Use pnpm.\n",
      ".codex/memories/notes.md": "# Decisions\n\n- Node 22 is required.\n",
      ".codex/skills/codex-skill/SKILL.md": SKILL.replace("team-review", "codex-skill"),
      ".codex/skills/codex-skill/references/guide.md": "Read the diff.",
    });
    const report = (await scanAgentSetups({ home, sources: ["codex"] })).sources[0]!;
    expect(report.memory.map((entry) => entry.origin.path)).toEqual([
      "AGENTS.md",
      "memories/notes.md",
    ]);
    expect(report.skills[0]!.source).toBe("codex");
  });

  test("reads Cursor rules without routing metadata and nested skills", async () => {
    const home = await fixture({
      ".cursor/AGENTS.md": "Answer briefly.\n",
      ".cursor/rules/style.mdc":
        "---\ndescription: Style\nglobs: *.ts\nalwaysApply: true\n---\nUse named exports.\n",
      ".cursor/skills/shipping/land-it/SKILL.md": SKILL.replace("team-review", "land-it"),
      ".cursor/skills/shipping/land-it/references/guide.md": "Read the diff.",
    });
    const report = (await scanAgentSetups({ home, sources: ["cursor"] })).sources[0]!;
    expect(report.memory.map((entry) => entry.text.split("\n")[0])).toEqual([
      "Answer briefly.",
      "Use named exports.",
    ]);
    expect(report.skills[0]!.name).toBe("land-it");
    expect(report.skills[0]!.origin.path).toBe("shipping/land-it/SKILL.md");
  });

  test("leaves credential-looking entries out and says why", async () => {
    const home = await fixture({
      ".claude/CLAUDE.md": "- OPENAI_API_KEY=sk-abcdefghijklmnop\n- Keep the changelog short.\n",
    });
    const report = (await scanAgentSetups({ home, sources: ["claude-code"] })).sources[0]!;
    expect(report.memory).toHaveLength(1);
    expect(report.memory[0]!.text).toContain("Keep the changelog short.");
    expect(report.skipped.some((row) => /credential/iu.test(row.reason))).toBe(true);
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
    expect(result.sources[1]!.memory).toEqual([]);
  });

  test("never follows a path from the caller and ignores unknown sources", async () => {
    const home = await fixture({ ".claude/CLAUDE.md": "One rule.\n" });
    const result = await scanAgentSetups({ home, sources: ["claude-code", "cursor"] });
    expect(result.sources.map((source) => source.location)).toEqual(["~/.claude", "~/.cursor"]);
  });
});
