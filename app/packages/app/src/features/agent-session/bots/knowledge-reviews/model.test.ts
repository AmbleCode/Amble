import { describe, expect, it, vi } from "vitest";
import type { SongLearningProposal, SongSpecialistMemory } from "@getpaseo/protocol/song-knowledge";
import {
  assertBotsReviewedMemory,
  assertBotsReviewedSkill,
  resolveBotsReviewScope,
  botsSkillNamespace,
  type BotsReviewClient,
} from "./model";

const target = {
  serverId: "host",
  agentId: "agent",
  workspaceId: "workspace",
  dotId: "dot",
  draftId: "draft",
};
const origin = {
  agentId: "agent",
  dotId: "dot",
  bindingRevision: 1,
  pageBindingRevision: 1,
  enrollmentId: "enrollment",
  createdAt: 100,
  method: "agent-reported" as const,
};
const memory: SongSpecialistMemory = {
  id: "memory",
  title: "Decision",
  text: "Keep exact scope.",
  revision: 1,
  enabled: true,
  deleted: false,
  origin,
  updatedAt: 100,
};
const skill: SongLearningProposal = {
  id: "proposal",
  requestId: "request",
  digest: "a".repeat(64),
  kind: "skill",
  title: "Skill",
  content: "# Reviewed skill",
  captureIds: ["capture"],
  origin,
  decision: "approved",
  decidedAt: 100,
  memoryId: null,
  appliedSkill: null,
};
function fixture() {
  const agent = {
    id: "agent",
    workspaceId: "workspace",
    cwd: "/worktree",
    provider: "claude",
    archivedAt: null,
  };
  const fetchAgent = vi.fn(async () => ({ agent, project: null }));
  const fetchWorkspaces = vi.fn(async () => ({
    entries: [{ id: "workspace", projectId: "project", archivingAt: null }],
    pageInfo: { hasMore: false, nextCursor: null },
  }));
  const listProjects = vi.fn(async () => ({
    projects: [
      { projectId: "project", projectDisplayName: "Actual project", projectCustomName: null },
    ],
  }));
  const client = { fetchAgent, fetchWorkspaces, listProjects } as unknown as BotsReviewClient;
  let current = client;
  const ports = {
    getClient: () => current,
    allowed: () => true,
    projectHint: () => "cached-project",
  };
  return {
    client,
    ports,
    fetchAgent,
    fetchWorkspaces,
    listProjects,
    replace: () => {
      current = {} as BotsReviewClient;
    },
  };
}
describe("Bots review target resolution", () => {
  it("uses fresh canonical workspace/project metadata and checks the agent again", async () => {
    const f = fixture();
    const scope = await resolveBotsReviewScope(target, f.ports);
    expect(scope).toMatchObject({
      cwd: "/worktree",
      projectId: "project",
      projectName: "Actual project",
      target,
    });
    expect(f.fetchAgent).toHaveBeenCalledTimes(2);
    expect(f.fetchWorkspaces).toHaveBeenCalledWith({
      filter: { projectId: "cached-project" },
      page: { limit: 200 },
    });
  });
  it("denies mismatched or archived canonical conversations before project reads", async () => {
    const f = fixture();
    f.fetchAgent.mockResolvedValue({
      agent: {
        id: "agent",
        workspaceId: "other",
        cwd: "/worktree",
        provider: "claude",
        archivedAt: null,
      },
      project: null,
    });
    await expect(resolveBotsReviewScope(target, f.ports)).rejects.toThrow("SONG_KNOWLEDGE_DENIED");
    expect(f.fetchWorkspaces).not.toHaveBeenCalled();
  });
  it("does not fabricate a project for a personal chat", async () => {
    const f = fixture();
    f.fetchWorkspaces.mockResolvedValue({
      entries: [],
      pageInfo: { hasMore: false, nextCursor: null },
    });
    await expect(resolveBotsReviewScope(target, f.ports)).rejects.toThrow(
      "SONG_KNOWLEDGE_PROJECT_UNAVAILABLE",
    );
    expect(f.listProjects).not.toHaveBeenCalled();
  });
  it("rejects a connection replacement while canonical reads are outstanding", async () => {
    const f = fixture();
    f.fetchAgent.mockImplementation(async () => {
      f.replace();
      return {
        agent: {
          id: "agent",
          workspaceId: "workspace",
          cwd: "/worktree",
          provider: "claude",
          archivedAt: null,
        },
        project: null,
      };
    });
    await expect(resolveBotsReviewScope(target, f.ports)).rejects.toThrow(
      "SONG_KNOWLEDGE_REVIEW_CHANGED",
    );
    expect(f.fetchWorkspaces).not.toHaveBeenCalled();
  });
  it("rechecks moved conversations after directory resolution", async () => {
    const f = fixture();
    f.fetchAgent.mockResolvedValueOnce({
      agent: {
        id: "agent",
        workspaceId: "workspace",
        cwd: "/old",
        provider: "claude",
        archivedAt: null,
      },
      project: null,
    });
    await expect(resolveBotsReviewScope(target, f.ports)).rejects.toThrow(
      "SONG_KNOWLEDGE_REVIEW_CHANGED",
    );
  });
});
describe("Bots reviewed record identity", () => {
  it("refuses deleted, revised or cross-conversation memories", () => {
    expect(() => assertBotsReviewedMemory(target, memory, memory)).not.toThrow();
    for (const changed of [
      { ...memory, deleted: true },
      { ...memory, revision: 2 },
      { ...memory, origin: { ...origin, agentId: "other" } },
    ])
      expect(() => assertBotsReviewedMemory(target, memory, changed)).toThrow(
        "SONG_KNOWLEDGE_REVIEW_CHANGED",
      );
  });
  it("requires the exact approved and unapplied skill draft", () => {
    expect(() => assertBotsReviewedSkill(target, skill, skill)).not.toThrow();
    for (const changed of [
      { ...skill, decision: "pending" as const },
      { ...skill, content: "# Edited" },
      {
        ...skill,
        appliedSkill: { id: "existing", projectId: "project", revision: "b".repeat(64) },
      },
    ])
      expect(() => assertBotsReviewedSkill(target, skill, changed)).toThrow(
        "SONG_KNOWLEDGE_REVIEW_CHANGED",
      );
    expect(botsSkillNamespace("Long / unsafe title")).toBe("song-long-unsafe-title");
  });
});
