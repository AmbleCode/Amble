import { expect, it, vi } from "vitest";
import {
  BotsKnowledgeService,
  type BotsKnowledgeAccess,
  type BotsKnowledgeState,
} from "./index.js";

async function fixture() {
  let state: BotsKnowledgeState | null = null;
  let id = 0;
  let sourceAllowed = true;
  const canDistill = vi.fn(
    async (_access: BotsKnowledgeAccess, learner: string, dot: string, source: string) =>
      sourceAllowed && learner === "learner" && dot === "dot" && source === "source",
  );
  const owner: BotsKnowledgeAccess = {
    ownerId: "owner",
    actor: "owner",
    authorize: async () => true,
    authorizeAgent: async () => true,
  };
  const access = (agentId: string): BotsKnowledgeAccess => ({ ...owner, actor: "agent", agentId });
  const service = new BotsKnowledgeService({
    persistence: {
      load: async () => structuredClone(state),
      save: async (_owner, next) => {
        state = structuredClone(next);
      },
    },
    resolveBinding: async (_access, agentId) => ({
      agentId,
      dotId: agentId === "foreign" ? "foreign" : "dot",
      revision: 1,
      spaceIds: ["space"],
    }),
    readThreadStamp: async () => ({ epoch: "epoch", sequence: 0 }),
    canDistill,
    newId: () => `id-${++id}`,
    now: () => 1,
  });
  const policy = { learning: true, research: true, memory: true, skillDelivery: false };
  for (const agentId of ["source", "learner", "ordinary", "foreign"])
    await service.execute(owner, { action: "bind_policy", agentId, expectedRevision: 0, policy });
  const captured = await service.execute(access("source"), {
    action: "record_research",
    agentId: "source",
    requestId: "capture",
    draft: {
      title: "Evidence",
      query: "Evidence",
      brief: "Grounded source brief",
      status: "complete",
      sources: [{ title: "Docs", url: "https://example.com", excerpt: "Evidence" }],
      limitations: [],
      errorCode: null,
    },
  });
  if (captured.type !== "capture") throw Error("fixture");
  const capture = captured.capture;
  const archive = () =>
    service.execute(owner, {
      action: "archive_capture",
      agentId: "source",
      captureId: capture.id,
      archived: true,
    });
  const propose = (agentId = "learner") =>
    service.execute(access(agentId), {
      action: "propose_learning",
      agentId,
      requestId: "distill",
      kind: "skill",
      title: "Reviewed workflow",
      content: "Complete reviewed workflow",
      captureIds: [capture.id],
    });
  return {
    service,
    owner,
    access,
    policy,
    capture,
    archive,
    propose,
    canDistill,
    revokeSource: () => {
      sourceAllowed = false;
    },
  };
}
it("configured distillation only collects owner-archived originally eligible evidence and still creates pending review", async () => {
  const f = await fixture();
  expect((await f.service.readLearningEvidence(f.access("learner"), "learner")).captures).toEqual(
    [],
  );
  await expect(f.propose()).rejects.toThrow("SONG_KNOWLEDGE_DENIED");
  await f.archive();
  expect(
    (await f.service.readLearningEvidence(f.access("learner"), "learner")).captures.map(
      (row) => row.id,
    ),
  ).toEqual([f.capture.id]);
  const proposal = await f.propose();
  expect(proposal.type === "proposal" && proposal.proposal.decision).toBe("pending");
  await expect(f.propose("ordinary")).rejects.toThrow("SONG_KNOWLEDGE_DENIED");
  await expect(f.propose("foreign")).rejects.toThrow("SONG_KNOWLEDGE_NOT_FOUND");
});
it("current source revocation and disabled collection prevent later reads and proposals", async () => {
  const f = await fixture();
  await f.archive();
  f.revokeSource();
  expect((await f.service.readLearningEvidence(f.access("learner"), "learner")).captures).toEqual(
    [],
  );
  await expect(f.propose()).rejects.toThrow("SONG_KNOWLEDGE_DENIED");
  const g = await fixture();
  await g.archive();
  await g.service.execute(g.owner, {
    action: "bind_policy",
    agentId: "source",
    expectedRevision: 1,
    policy: { ...g.policy, learning: false },
  });
  expect((await g.service.readLearningEvidence(g.access("learner"), "learner")).captures).toEqual(
    [],
  );
  await expect(g.propose()).rejects.toThrow("SONG_KNOWLEDGE_DENIED");
});
