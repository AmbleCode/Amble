import { describe, expect, test, vi } from "vitest";
import type { AgentSetupScanResult, AgentSetupSkill } from "@getpaseo/protocol/agent-setup-import";
import type { SetupImportPreview } from "@getpaseo/protocol/setup-import";
import { emptyBrief, type ProjectBrief } from "../project-memory/brief";
import type { BriefSnapshot } from "../project-memory/repository";
import { openAgentImport, type AgentImportPorts } from "./model";

const hash = (value: string) => value.repeat(64).slice(0, 64);

function entry(id: string, title: string, text: string) {
  return {
    id: hash(id),
    title,
    text: `${text}\n\nImported from Claude Code (CLAUDE.md).`,
    source: "claude-code" as const,
    origin: { path: "CLAUDE.md", heading: title },
  };
}

function skill(name: string): AgentSetupSkill {
  return {
    id: hash(name),
    name,
    description: "A reviewed skill.",
    source: "claude-code",
    origin: { path: `skills/${name}/SKILL.md`, heading: null },
    files: [
      {
        path: "SKILL.md",
        content: `---\nname: ${name}\ndescription: A reviewed skill.\n---\n\nDo the thing.\n`,
      },
    ],
    omitted: [],
    blockedReason: null,
  };
}

function report(
  entries = [entry("a", "House style", "Prefer small commits.")],
  skills = [skill("team-review")],
): AgentSetupScanResult {
  return {
    sources: [
      {
        source: "claude-code",
        found: true,
        location: "~/.claude",
        memory: entries,
        skills,
        skipped: [{ kind: "file", path: ".credentials.json", reason: "Not read." }],
      },
    ],
    notices: ["Only text is read."],
  };
}

function snapshot(brief: ProjectBrief = emptyBrief()): BriefSnapshot {
  return { brief, revision: "r1", modifiedAt: "2026-12-12T00:00:00.000Z" };
}

function ports(overrides: Partial<AgentImportPorts> = {}) {
  const base: AgentImportPorts = {
    scan: vi.fn(async () => report()),
    memory: {
      load: vi.fn(async () => snapshot()),
      save: vi.fn(async (brief, expected) => {
        expect(expected.revision).toBe("r1");
        return snapshot(brief);
      }),
    },
    skill: {
      preview: vi.fn(
        async (): Promise<SetupImportPreview> => ({
          revision: "a".repeat(64),
          destination: ".agents/skills/team-review, .claude/skills/team-review",
          source: "Claude Code: skills/team-review/SKILL.md",
          files: [
            {
              path: ".agents/skills/team-review/SKILL.md",
              content: "definition",
              previousContent: null,
              status: "new",
            },
          ],
        }),
      ),
      apply: vi.fn(async () => ({
        status: "imported" as const,
        files: [{ path: ".agents/skills/team-review/SKILL.md", status: "imported" as const }],
      })),
    },
  };
  return { ...base, ...overrides };
}

const projectId = "project-1";

describe("agent import model", () => {
  test("scan fills the selection step without writing", async () => {
    const p = ports();
    const model = openAgentImport(p, projectId);
    await model.scan();
    expect(model.getState().phase).toBe("select");
    expect(model.getState().selectedEntries).toEqual([]);
    expect(model.getState().selectedSkills).toEqual([]);
    expect(p.memory!.save).not.toHaveBeenCalled();
    expect(p.skill!.apply).not.toHaveBeenCalled();
  });

  test("review shows the exact text and skips an entry Memory already holds", async () => {
    const first = entry("a", "House style", "Prefer small commits.");
    const brief = emptyBrief();
    brief.decisions.push({
      id: "existing",
      kind: "convention",
      title: "House style",
      text: first.text,
      recall: true,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      origin: { conversationId: null, provider: null, method: "explicit-save" },
    });
    const p = ports({
      scan: vi.fn(async () => report([first, entry("b", "Docs", "Update the changelog.")])),
      memory: {
        load: vi.fn(async () => snapshot(brief)),
        save: vi.fn(async (next) => snapshot(next)),
      },
    });
    const model = openAgentImport(p, projectId);
    await model.scan();
    model.toggleEntry(first.id);
    model.toggleEntry(entry("b", "Docs", "Update the changelog.").id);
    await model.review();
    const plan = model.getState().plan!;
    expect(plan.memory.rows.map((row) => row.status)).toEqual(["duplicate", "new"]);
    expect(plan.memory.rows[1]!.text).toContain("Update the changelog.");
    expect(plan.memory.slots).toBe(39);
  });

  test("nothing is written until the person turns on the review switch", async () => {
    const p = ports();
    const model = openAgentImport(p, projectId);
    await model.scan();
    model.toggleEntry(hash("a"));
    await model.review();
    await model.importReviewed();
    expect(p.memory!.save).not.toHaveBeenCalled();
    expect(model.getState().phase).toBe("review");
  });

  test("import saves new decisions with the reviewed revision, then applies each skill", async () => {
    const p = ports();
    const model = openAgentImport(p, projectId);
    await model.scan();
    model.toggleEntry(hash("a"));
    model.toggleSkill(hash("team-review"));
    await model.review();
    model.approve(true);
    await model.importReviewed();
    expect(p.memory!.save).toHaveBeenCalledOnce();
    const saved = vi.mocked(p.memory!.save).mock.calls[0]![0];
    expect(saved.decisions).toHaveLength(1);
    expect(saved.decisions[0]!.kind).toBe("convention");
    expect(saved.decisions[0]!.origin.provider).toBeNull();
    expect(p.skill!.preview).toHaveBeenCalledOnce();
    expect(p.skill!.apply).toHaveBeenCalledWith(
      expect.objectContaining({ projectId, kind: "skill", namespace: "team-review" }),
      "a".repeat(64),
      false,
    );
    expect(model.getState().result?.memory.added).toBe(1);
    expect(model.getState().result?.skills[0]?.status).toBe("imported");
  });

  test("a skill destination conflict blocks apply until it is renamed or deselected", async () => {
    const p = ports({
      skill: {
        preview: vi.fn(async () => ({
          revision: "b".repeat(64),
          destination: ".agents/skills/team-review",
          source: "Claude Code",
          files: [
            {
              path: ".agents/skills/team-review/SKILL.md",
              content: "existing",
              previousContent: "other",
              status: "conflict" as const,
            },
          ],
        })),
        apply: vi.fn(),
      },
    });
    const model = openAgentImport(p, projectId);
    await model.scan();
    model.toggleSkill(hash("team-review"));
    await model.review();
    expect(model.getState().plan!.skills[0]!.error).toMatch(/already exists/iu);
    model.approve(true);
    await model.importReviewed();
    expect(p.skill!.apply).not.toHaveBeenCalled();
  });

  test("renaming a skill rewrites its reviewed SKILL.md name", async () => {
    const p = ports();
    const model = openAgentImport(p, projectId);
    await model.scan();
    model.toggleSkill(hash("team-review"));
    model.renameSkill(hash("team-review"), "team-review-two");
    await model.review();
    const request = vi.mocked(p.skill!.preview).mock.calls[0]![0];
    const definition = request.files.find((file) => file.path === "SKILL.md");
    expect(definition?.content).toContain("name: team-review-two");
    expect(model.getState().plan?.skills[0]?.namespace).toBe("team-review-two");
  });

  test("two selected skills cannot share a destination name", async () => {
    const p = ports({
      scan: vi.fn(async () => report([], [skill("one"), { ...skill("one"), id: hash("two") }])),
    });
    const model = openAgentImport(p, projectId);
    await model.scan();
    model.toggleSkill(hash("one"));
    model.toggleSkill(hash("two"));
    await model.review();
    expect(model.getState().error).toMatch(/same name/iu);
    expect(p.skill!.preview).not.toHaveBeenCalled();
  });

  test("Memory full leaves later entries out instead of replacing any", async () => {
    const brief = emptyBrief();
    for (let index = 0; index < 40; index++)
      brief.decisions.push({
        id: `d${index}`,
        kind: "convention",
        title: `Saved ${index}`,
        text: `Saved ${index}`,
        recall: true,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        origin: { conversationId: null, provider: null, method: "explicit-save" },
      });
    const p = ports({
      memory: { load: vi.fn(async () => snapshot(brief)), save: vi.fn() },
    });
    const model = openAgentImport(p, projectId);
    await model.scan();
    model.toggleEntry(hash("a"));
    await model.review();
    expect(model.getState().plan!.memory.rows[0]!.status).toBe("overflow");
  });

  test("a scan failure keeps the draft and explains itself", async () => {
    const p = ports({
      scan: vi.fn(async () => Promise.reject(new Error("AGENT_SETUP_UNSUPPORTED"))),
    });
    const model = openAgentImport(p, projectId);
    await model.scan();
    expect(model.getState().phase).toBe("idle");
    expect(model.getState().error).toMatch(/newer Amble host/iu);
  });
});
