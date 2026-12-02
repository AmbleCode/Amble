import { describe, expect, it, vi } from "vitest";
import { createLearningEvidenceReader, type LearningSourceOwners } from "./sources.js";
import { fixture, learner } from "./test-fixtures.js";
import { createBotsLearnerValidator } from "./learners.js";

function sourceFixture() {
  const f = fixture();
  const message = {
    id: "m1",
    conversationId: "chat",
    role: "user" as const,
    provider: "provider",
    text: "Correction",
    timestamp: "2026-10-27T00:00:00Z",
    revision: "r1",
    sourceRevision: "s1",
  };
  const owners: LearningSourceOwners = {
    readDirectory: vi.fn(async () => ({ documents: [], current: async () => true })),
    readUrl: vi.fn(async () => ({ documents: [], current: async () => true })),
    resolveProjectAccess: async () => ({
      projectId: "project",
      root: "host-owned-root",
      current: () => true,
      authorize: async () => true,
    }),
    messages: { readSelectedMessage: vi.fn(async () => message) },
    assertFinishedTurn: vi.fn(async () => {}),
    resolveGitAccess: async () => ({
      projectId: "project",
      workspaceId: "worktree",
      root: "checkout",
      projectRoot: "registered-root",
      current: () => true,
      authorize: async () => true,
    }),
    gitHistory: {
      execute: vi.fn(async () => ({
        type: "analysis" as const,
        range: { base: "main", head: "HEAD", maxCommits: 10 },
        source: {
          baseOid: "a".repeat(40),
          headOid: "b".repeat(40),
          mergeBaseOid: null,
          revision: "c".repeat(64),
          commitsAnalyzed: 1,
          commitsTruncated: false,
          filesAnalyzed: 1,
          filesExcluded: 0,
        },
        proposals: [],
        notices: [],
      })),
      assertResponseCurrent: vi.fn(async () => {}),
    },
  };
  return { ...f, owners, message, read: createLearningEvidenceReader(owners) };
}
describe("existing learning source owners", () => {
  it.each(["../../foreign", "C:/private", "/root", "a/../b", "a\\b"])(
    "denies nonproject directory %s before the filesystem owner",
    async (relativePath) => {
      const { access, owners, read } = sourceFixture();
      await expect(read(access, { kind: "directory", relativePath })).rejects.toMatchObject({
        code: "SKILL_LEARNING_INVALID",
      });
      expect(owners.readDirectory).not.toHaveBeenCalled();
    },
  );
  it.each(["file:///private", "ftp://example.test/file", "https://user:secret@example.test/"])(
    "rejects unsupported/credential URL %s",
    async (url) => {
      const { access, owners, read } = sourceFixture();
      await expect(read(access, { kind: "url", url })).rejects.toMatchObject({
        code: "SKILL_LEARNING_INVALID",
      });
      expect(owners.readUrl).not.toHaveBeenCalled();
    },
  );
  it("delegates directory and URL reads to their authorized existing owners", async () => {
    const { access, owners, read } = sourceFixture();
    await read(access, { kind: "directory", relativePath: "docs" });
    await read(access, { kind: "url", url: "https://example.test/guide" });
    expect(owners.readDirectory).toHaveBeenCalledWith(access, "docs");
    expect(owners.readUrl).toHaveBeenCalledWith(access, "https://example.test/guide");
  });
  it("reads only exact selected messages and rechecks revisions", async () => {
    const { access, owners, message, read } = sourceFixture();
    const result = await read(access, {
      kind: "conversation",
      conversationId: "chat",
      messageIds: ["m1"],
      finishedTurnId: "turn",
    });
    expect(result.documents).toEqual([
      { ref: "conversation:chat:m1", revision: "r1", text: '{"role":"user","text":"Correction"}' },
    ]);
    expect(owners.assertFinishedTurn).toHaveBeenCalledWith(access, "chat", "turn", ["m1"]);
    owners.messages.readSelectedMessage = async () => ({ ...message, revision: "r2" });
    expect(await result.current()).toBe(false);
  });
  it("denies foreign message identity and unfinished-turn evidence", async () => {
    const { access, owners, message, read } = sourceFixture();
    owners.messages.readSelectedMessage = async () => ({ ...message, conversationId: "foreign" });
    await expect(
      read(access, { kind: "conversation", conversationId: "chat", messageIds: ["m1"] }),
    ).rejects.toMatchObject({ code: "SKILL_LEARNING_DENIED" });
    owners.assertFinishedTurn = async () => {
      throw new Error("TURN_NOT_FINISHED");
    };
    await expect(
      read(access, {
        kind: "conversation",
        conversationId: "chat",
        messageIds: ["m1"],
        finishedTurnId: "turn",
      }),
    ).rejects.toThrow("TURN_NOT_FINISHED");
  });
  it("composes Git history analysis and its current-response proof without its import/write paths", async () => {
    const { access, owners, read } = sourceFixture();
    const result = await read(access, {
      kind: "git-history",
      base: "main",
      head: "HEAD",
      maxCommits: 10,
    });
    expect(owners.gitHistory.execute).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: "project" }),
      { action: "analyze", range: { base: "main", head: "HEAD", maxCommits: 10 } },
    );
    expect(await result.current()).toBe(true);
    expect(owners.gitHistory.assertResponseCurrent).toHaveBeenCalledTimes(1);
  });
  it("uses only Song's exact configured canonical learner and the owner's cheaper-model selection", async () => {
    const { access } = fixture();
    const validateCheaperChoice = vi.fn(async () => false);
    const validate = createBotsLearnerValidator({
      readConfiguration: async () => ({
        learningAgentId: learner.agentId,
        model: { provider: learner.provider, model: learner.model },
        current: async () => true,
      }),
      validateLearningAgent: async () => true,
      validateCheaperChoice,
    });
    expect(await validate(access, learner, "learn")).toBe(true);
    expect(await validate(access, { ...learner, model: "different" }, "learn")).toBe(false);
    expect(await validate(access, learner, "refine")).toBe(false);
    expect(validateCheaperChoice).toHaveBeenCalledWith(access, learner);
  });
});
