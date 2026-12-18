import { describe, expect, test, vi } from "vitest";
import type { AgentSetupScanResult, AgentSetupSkill } from "@getpaseo/protocol/agent-setup-import";
import type { SetupImportPreview } from "@getpaseo/protocol/setup-import";
import { openAgentImport, type AgentImportPorts } from "./model";

const hash = (value: string) => value.repeat(64).slice(0, 64);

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

function report(skills = [skill("team-review")]): AgentSetupScanResult {
  return {
    sources: [
      {
        source: "claude-code",
        found: true,
        location: "~/.claude",
        skills,
        skipped: [{ kind: "file", path: ".credentials.json", reason: "Not read." }],
      },
    ],
    notices: ["Only text is read."],
  };
}

function ports(overrides: Partial<AgentImportPorts> = {}) {
  const base: AgentImportPorts = {
    scan: vi.fn(async () => report()),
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
    expect(model.getState().selectedSkills).toEqual([]);
    expect(model.getState().report?.sources[0]).not.toHaveProperty("memory");
    expect(p.skill!.apply).not.toHaveBeenCalled();
  });

  test("nothing is written until the person turns on the review switch", async () => {
    const p = ports();
    const model = openAgentImport(p, projectId);
    await model.scan();
    model.toggleSkill(hash("team-review"));
    await model.review();
    await model.importReviewed();
    expect(p.skill!.apply).not.toHaveBeenCalled();
    expect(model.getState().phase).toBe("review");
  });

  test("import applies each reviewed skill", async () => {
    const p = ports();
    const model = openAgentImport(p, projectId);
    await model.scan();
    model.toggleSkill(hash("team-review"));
    await model.review();
    model.approve(true);
    await model.importReviewed();
    expect(p.skill!.preview).toHaveBeenCalledOnce();
    expect(p.skill!.apply).toHaveBeenCalledWith(
      expect.objectContaining({ projectId, kind: "skill", namespace: "team-review" }),
      "a".repeat(64),
      false,
    );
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
      scan: vi.fn(async () => report([skill("one"), { ...skill("one"), id: hash("two") }])),
    });
    const model = openAgentImport(p, projectId);
    await model.scan();
    model.toggleSkill(hash("one"));
    model.toggleSkill(hash("two"));
    await model.review();
    expect(model.getState().error).toMatch(/same name/iu);
    expect(p.skill!.preview).not.toHaveBeenCalled();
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

  test("selecting nothing asks for a skill and never mentions memory", async () => {
    const p = ports();
    const model = openAgentImport(p, projectId);
    await model.scan();
    await model.review();
    expect(model.getState().error).toBe("Choose at least one skill to review.");
  });
});
