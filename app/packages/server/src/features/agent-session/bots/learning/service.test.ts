import { describe, expect, it, vi } from "vitest";
import { learningHash, publishedSkillDigest, publicationFiles } from "./bundle.js";
import type {
  SongLearningRequest,
  SongLearningResult,
  SongLearningModel,
} from "@getpaseo/protocol/song-learning";
import {
  BotsKnowledgeService,
  type BotsKnowledgeAccess,
  type BotsKnowledgeState,
} from "../knowledge/index.js";
import { BotsLearningService, BotsLearningError, type BotsLearningState } from "./index.js";

function fixture() {
  let allowed = true;
  let pageRevision = 1;
  let runtimeAllowed = true;
  let serial = 0;
  let knowledgeState: BotsKnowledgeState | null = null;
  let learningState: BotsLearningState | null = null;
  const owner: BotsKnowledgeAccess = {
    ownerId: "owner",
    actor: "owner",
    authorize: async () => allowed,
    authorizeAgent: async (id) => ["agent", "learner", "other-dot"].includes(id),
  };
  const agent: BotsKnowledgeAccess = {
    ownerId: "owner",
    actor: "agent",
    agentId: "agent",
    authorize: async () => allowed,
  };
  const knowledge = new BotsKnowledgeService({
    persistence: {
      load: async () => structuredClone(knowledgeState),
      save: async (_owner, state) => {
        knowledgeState = structuredClone(state);
      },
    },
    resolveBinding: async (_access, agentId) => ({
      agentId,
      dotId: agentId === "other-dot" ? "other-dot" : "dot",
      revision: pageRevision,
      spaceIds: ["space"],
    }),
    readThreadStamp: async () => ({ epoch: "epoch", sequence: 0 }),
    newId: () => `knowledge-${++serial}`,
    now: () => 100,
  });
  const resolveAccess = vi.fn(
    async (agentId: string): Promise<BotsKnowledgeAccess> => ({
      ...agent,
      agentId,
    }),
  );
  const persistence = {
    load: vi.fn(async () => structuredClone(learningState)),
    save: vi.fn(async (_owner: string, state: BotsLearningState) => {
      learningState = structuredClone(state);
    }),
  };
  const validateLearningAgent = vi.fn(
    async (_access: BotsKnowledgeAccess, agentId: string, model: SongLearningModel) =>
      agentId === "learner" && model.provider === "mock" && model.model === "learning",
  );
  const readSchedule = vi.fn(async (_access: BotsKnowledgeAccess, id: string, agentId: string) =>
    id === "schedule" && agentId === "learner"
      ? { id, enabled: true, nextRunAt: "2026-10-20T00:00:00Z" }
      : null,
  );
  const assertRuntimeAllowed = vi.fn(async () => {
    if (!runtimeAllowed) throw new BotsLearningError("SONG_LEARNING_DENIED");
  });
  const service = new BotsLearningService({
    knowledge: { service: knowledge, resolveAccess },
    persistence,
    validateLearningAgent,
    readSchedule,
    assertRuntimeAllowed,
    newId: () => `learning-${++serial}`,
    now: () => 200,
  });
  const run = (request: SongLearningRequest | unknown, access = owner, signal?: AbortSignal) =>
    service.execute(access, request, signal);
  const policy = { research: true, memory: true, learning: true, skillDelivery: true };
  const bind = (patch = {}, expectedRevision = 0, agentId = "agent") =>
    knowledge.execute(owner, {
      action: "bind_policy",
      agentId,
      expectedRevision,
      policy: { ...policy, ...patch },
    });
  const proposal = async (decision = "approve") => {
    const capture = await knowledge.execute(agent, {
      action: "record_research",
      agentId: "agent",
      requestId: `capture-${++serial}`,
      draft: {
        title: "Evidence",
        query: "Documented behavior",
        brief: "Bounded evidence",
        sources: [{ title: "Docs", url: "https://example.com/docs", excerpt: "Evidence" }],
        status: "complete",
        limitations: [],
        errorCode: null,
      },
    });
    if (capture.type !== "capture") throw Error("fixture capture");
    const proposed = await knowledge.execute(agent, {
      action: "propose_learning",
      agentId: "agent",
      requestId: `proposal-${++serial}`,
      kind: "skill",
      title: "Reviewed research",
      content:
        "---\nname: reviewed-research\ndescription: Reviewed source workflow\n---\nUse source evidence and retain limitations.",
      captureIds: [capture.capture.id],
    });
    if (proposed.type !== "proposal") throw Error("fixture proposal");
    if (decision !== "pending")
      await knowledge.execute(owner, {
        action: "decide_proposal",
        agentId: "agent",
        proposalId: proposed.proposal.id,
        expectedDigest: proposed.proposal.digest,
        decision,
      });
    return proposed.proposal;
  };
  const publish = async () => {
    const p = await proposal();
    return run({ action: "publish", agentId: "agent", proposalId: p.id, expectedDigest: p.digest });
  };
  const result = <T extends SongLearningResult["type"]>(value: SongLearningResult, type: T) => {
    expect(value.type).toBe(type);
    return value as Extract<SongLearningResult, { type: T }>;
  };
  return {
    service,
    knowledge,
    owner,
    agent,
    run,
    bind,
    proposal,
    publish,
    persistence,
    validateLearningAgent,
    readSchedule,
    assertRuntimeAllowed,
    result,
    revoke: () => {
      allowed = false;
    },
    pause: () => {
      runtimeAllowed = false;
    },
    changePage: () => {
      pageRevision++;
    },
    corrupt: () => {
      if (learningState?.skills[0]) learningState.skills[0].content = "tampered";
    },
    corruptFile: () => {
      if (learningState?.skills[0]?.files?.[0])
        learningState.skills[0].files[0].content = "tampered";
    },
  };
}

describe("Music reviewed publication and snapshot delivery", () => {
  it("invalidates publication mutation proofs before a deferred withdrawal commit completes", async () => {
    const f = fixture();
    await f.bind();
    const skill = f.result(await f.publish(), "published").skill;
    const proof = await f.service.readPublishedVersionProof(f.owner, "agent", skill.id);
    expect(proof?.current()).toBe(true);
    let enter!: () => void, release!: () => void;
    const entered = new Promise<void>((resolve) => {
      enter = resolve;
    });
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    const persist = f.persistence.save.getMockImplementation()!;
    f.persistence.save.mockImplementationOnce(async (...args) => {
      enter();
      await released;
      return persist(...args);
    });
    const pending = f.run({
      action: "withdraw",
      agentId: "agent",
      skillId: skill.id,
      expectedDigest: skill.digest,
    });
    await entered;
    expect(proof?.current()).toBe(false);
    release();
    await pending;
    const withdrawn = await f.service.readPublishedVersionProof(f.owner, "agent", skill.id);
    expect(withdrawn?.skill.withdrawn).toBe(true);
    expect(withdrawn?.current()).toBe(true);
  });
  it("binds only canonical admission run tokens to exact persisted snapshots without changing wire digests", async () => {
    const f = fixture();
    await f.bind();
    const published = f.result(await f.publish(), "published").skill;
    const snapshot = await f.service.prepareTurn(
      f.agent,
      "agent",
      undefined,
      "canonical-run-token",
    );
    expect(snapshot).not.toBeNull();
    expect(snapshot).not.toHaveProperty("runToken");
    const bound = await f.service.readRunDeliveryMetadata(f.owner, "agent", "canonical-run-token");
    expect(bound).toHaveLength(1);
    expect(bound[0]).toMatchObject({
      id: snapshot!.id,
      skills: [
        {
          id: published.id,
          digest: published.digest,
          version: String(published.publishedAt),
          withdrawn: false,
        },
      ],
    });
    expect(await f.service.readRunDeliveryMetadata(f.owner, "agent", "different-run")).toEqual([]);
    await expect(
      f.run({ action: "prepare_delivery", agentId: "agent", runToken: "client-forged" }),
    ).rejects.toThrow("SONG_LEARNING_INVALID");
    await expect(
      f.service.readRunDeliveryMetadata(f.agent, "agent", "canonical-run-token"),
    ).rejects.toThrow("SONG_LEARNING_DENIED");
    await f.run({
      action: "withdraw",
      agentId: "agent",
      skillId: published.id,
      expectedDigest: published.digest,
    });
    const historical = await f.service.readRunDeliveryMetadata(
      f.owner,
      "agent",
      "canonical-run-token",
    );
    expect(historical[0].skills[0].withdrawn).toBe(true);
    expect(JSON.stringify(historical)).not.toContain(published.content);
  });

  it("previews every exact text file and requires that bundle digest before immutable publication and canonical reads", async () => {
    const f = fixture();
    await f.bind();
    const p = await f.proposal();
    const files = [
      { path: "references/source.md", content: " Exact companion text\n" },
      { path: "scripts/example.py", content: "print('documentation only')\n" },
    ];
    const request = { agentId: "agent", proposalId: p.id, expectedDigest: p.digest, files };
    const preview = f.result(
      await f.run({ action: "preview_publication", ...request }),
      "publication-preview",
    ).preview;
    expect(preview.files.map((file) => file.path)).toEqual([
      "SKILL.md",
      ...files.map((file) => file.path),
    ]);
    expect(preview.files[0]!.content).toBe(p.content);
    expect(f.persistence.save).not.toHaveBeenCalled();
    await expect(f.run({ action: "publish", ...request })).rejects.toThrow(
      "SONG_LEARNING_REVIEW_CHANGED",
    );
    await expect(
      f.run({ action: "publish", ...request, expectedBundleDigest: "0".repeat(64) }),
    ).rejects.toThrow("SONG_LEARNING_REVIEW_CHANGED");
    await expect(f.run({ action: "preview_publication", ...request }, f.agent)).rejects.toThrow(
      "SONG_LEARNING_DENIED",
    );
    const publish = { action: "publish", ...request, expectedBundleDigest: preview.bundleDigest };
    const skill = f.result(await f.run(publish), "published").skill;
    expect(skill.files?.[0]?.content).toBe(files[0]!.content);
    expect(await f.run(publish)).toEqual({ type: "published", skill });
    await expect(f.run({ ...publish, files: [] })).rejects.toThrow("SONG_LEARNING_REVIEW_CHANGED");
    const snapshot = await f.service.prepareTurn(f.agent, "agent");
    const read = {
      action: "read_skill_file",
      agentId: "agent",
      snapshotId: snapshot!.id,
      skillId: skill.id,
      path: files[0]!.path,
    };
    expect(f.result(await f.run(read, f.agent), "file")).toMatchObject(files[0]!);
    expect(f.result(await f.run({ ...read, path: "SKILL.md" }, f.agent), "file").content).toBe(
      p.content,
    );
    await expect(f.run({ ...read, path: "references/absent.md" }, f.agent)).rejects.toThrow(
      "SONG_LEARNING_NOT_FOUND",
    );
    await f.run({
      action: "withdraw",
      agentId: "agent",
      skillId: skill.id,
      expectedDigest: skill.digest,
    });
    await expect(f.run(read, f.agent)).rejects.toThrow("SONG_LEARNING_NOT_FOUND");
  });
  it("denies traversal, path collisions, binary/unpaired text and byte ceilings before publication writes", async () => {
    const f = fixture();
    await f.bind();
    const p = await f.proposal();
    const preview = (files: unknown) =>
      f.run({
        action: "preview_publication",
        agentId: "agent",
        proposalId: p.id,
        expectedDigest: p.digest,
        files,
      });
    for (const path of [
      "../secret",
      "a/../secret",
      "/root",
      "C:/secret",
      "a\\b",
      "a//b",
      "./a",
      "SKILL.md",
      "skill.MD",
    ])
      await expect(preview([{ path, content: "text" }])).rejects.toThrow("SONG_LEARNING_INVALID");
    for (const files of [
      [
        { path: "A.md", content: "a" },
        { path: "a.md", content: "b" },
      ],
      [
        { path: "folder", content: "a" },
        { path: "folder/file.md", content: "b" },
      ],
      [{ path: "binary.txt", content: "\u0000binary" }],
      [{ path: "invalid.txt", content: "\ud800" }],
      [{ path: "large.md", content: "界".repeat(8001) }],
    ])
      await expect(preview(files)).rejects.toThrow("SONG_LEARNING_INVALID");
    await expect(
      preview(
        Array.from({ length: 3 }, (_, i) => ({ path: `file-${i}.md`, content: "x".repeat(24000) })),
      ),
    ).rejects.toThrow("SONG_LEARNING_LIMIT");
    expect(f.persistence.save).not.toHaveBeenCalled();
    expect(() => publicationFiles("界".repeat(8001))).toThrow("SONG_LEARNING_INVALID");
  });
  it("preserves legacy digests for absent/empty companions and rejects durable companion tampering", async () => {
    const f = fixture();
    await f.bind();
    const p = await f.proposal();
    const legacy = {
      dotId: "dot",
      proposalId: p.id,
      proposalDigest: p.digest,
      name: p.title,
      content: p.content,
    };
    const digest = learningHash([
      legacy.dotId,
      legacy.proposalId,
      legacy.proposalDigest,
      legacy.name,
      legacy.content,
    ]);
    expect(publishedSkillDigest(legacy)).toBe(digest);
    expect(publishedSkillDigest({ ...legacy, files: [] })).toBe(digest);
    const files = [{ path: "guide.md", content: "approved" }];
    const preview = f.result(
      await f.run({
        action: "preview_publication",
        agentId: "agent",
        proposalId: p.id,
        expectedDigest: p.digest,
        files,
      }),
      "publication-preview",
    ).preview;
    await f.run({
      action: "publish",
      agentId: "agent",
      proposalId: p.id,
      expectedDigest: p.digest,
      files,
      expectedBundleDigest: preview.bundleDigest,
    });
    f.corruptFile();
    await expect(f.run({ action: "status", agentId: "agent" })).rejects.toThrow(
      "SONG_LEARNING_UNAVAILABLE",
    );
    expect(f.persistence.save).toHaveBeenCalledTimes(1);
  });
  it("authenticates before parsing or loading and denies arbitrary or foreign targets", async () => {
    const f = fixture();
    f.revoke();
    await expect(f.run({ invalid: true })).rejects.toThrow("SONG_LEARNING_DENIED");
    expect(f.persistence.load).not.toHaveBeenCalled();
    const g = fixture();
    await g.bind();
    await expect(g.run({ action: "status", agentId: "agent", ownerId: "foreign" })).rejects.toThrow(
      "SONG_LEARNING_INVALID",
    );
    await expect(g.run({ action: "status", agentId: "learner" }, g.agent)).rejects.toThrow(
      "SONG_LEARNING_DENIED",
    );
  });
  it("never lets an agent publish or publish an unapproved/changed proposal", async () => {
    const f = fixture();
    await f.bind();
    const pending = await f.proposal("pending");
    const req = {
      action: "publish",
      agentId: "agent",
      proposalId: pending.id,
      expectedDigest: pending.digest,
    };
    await expect(f.run(req)).rejects.toThrow("SONG_LEARNING_DENIED");
    await expect(f.run(req, f.agent)).rejects.toThrow("SONG_LEARNING_DENIED");
    const approved = await f.proposal();
    await expect(
      f.run({ ...req, proposalId: approved.id, expectedDigest: "0".repeat(64) }),
    ).rejects.toThrow("SONG_LEARNING_REVIEW_CHANGED");
    expect(f.persistence.save).not.toHaveBeenCalled();
  });
  it("publishes exact approved bytes once and isolates other specialists", async () => {
    const f = fixture();
    await f.bind();
    const p = await f.proposal();
    const request = {
      action: "publish",
      agentId: "agent",
      proposalId: p.id,
      expectedDigest: p.digest,
    };
    const first = f.result(await f.run(request), "published");
    expect(first.skill.content).toBe(p.content);
    expect(await f.run(request)).toEqual(first);
    expect(f.persistence.save).toHaveBeenCalledTimes(1);
    await f.bind({}, 0, "other-dot");
    expect(
      f.result(await f.run({ action: "status", agentId: "other-dot" }), "status").skills,
    ).toEqual([]);
  });
  it("does not deliver until opted in, and collection consent is independent of skill delivery", async () => {
    const f = fixture();
    await f.bind();
    await f.publish();
    await f.bind({ learning: false, skillDelivery: false }, 1);
    expect(await f.service.prepareTurn(f.agent, "agent")).toBeNull();
    await f.bind({ learning: false, skillDelivery: true }, 2);
    expect((await f.service.prepareTurn(f.agent, "agent"))?.skills).toHaveLength(1);
  });
  it("binds immutable file/load results to the admitted snapshot and rejects arbitrary paths", async () => {
    const f = fixture();
    await f.bind();
    const first = f.result(await f.publish(), "published").skill;
    const snapshot = await f.service.prepareTurn(f.agent, "agent");
    expect(snapshot).not.toBeNull();
    await f.publish();
    const loaded = f.result(
      await f.run(
        { action: "load_skill", agentId: "agent", snapshotId: snapshot!.id, skillId: first.id },
        f.agent,
      ),
      "skill",
    );
    expect(loaded.skill).toEqual(first);
    const file = f.result(
      await f.run(
        {
          action: "read_skill_file",
          agentId: "agent",
          snapshotId: snapshot!.id,
          skillId: first.id,
          path: "SKILL.md",
        },
        f.agent,
      ),
      "file",
    );
    expect(file.content).toBe(first.content);
    await expect(
      f.run(
        {
          action: "read_skill_file",
          agentId: "agent",
          snapshotId: snapshot!.id,
          skillId: first.id,
          path: "../credentials",
        },
        f.agent,
      ),
    ).rejects.toThrow("SONG_LEARNING_INVALID");
    expect(snapshot!.skills).toHaveLength(1);
  });
  it("fails closed on stale binding, disabled delivery, pause, cancellation and revoked caller", async () => {
    const f = fixture();
    await f.bind();
    const skill = f.result(await f.publish(), "published").skill;
    const snapshot = await f.service.prepareTurn(f.agent, "agent");
    const req = {
      action: "load_skill",
      agentId: "agent",
      snapshotId: snapshot!.id,
      skillId: skill.id,
    };
    await f.bind({}, 1);
    await expect(f.run(req, f.agent)).rejects.toThrow("SONG_LEARNING_STALE_SNAPSHOT");
    await f.bind({ skillDelivery: false }, 2);
    await expect(f.run(req, f.agent)).rejects.toThrow("SONG_LEARNING_DENIED");
    await expect(f.run(req, f.agent, AbortSignal.abort())).rejects.toThrow(
      "SONG_LEARNING_CANCELLED",
    );
    f.pause();
    await expect(f.run(req, f.agent)).rejects.toThrow("SONG_LEARNING_DENIED");
    f.revoke();
    await expect(f.run(req, f.agent)).rejects.toThrow("SONG_LEARNING_DENIED");
  });
  it("withdrawal immediately revokes issued snapshots and cannot be undone by retry publication", async () => {
    const f = fixture();
    await f.bind();
    const p = await f.proposal();
    const publish = {
      action: "publish",
      agentId: "agent",
      proposalId: p.id,
      expectedDigest: p.digest,
    };
    const skill = f.result(await f.run(publish), "published").skill;
    const snapshot = await f.service.prepareTurn(f.agent, "agent");
    await f.run({
      action: "withdraw",
      agentId: "agent",
      skillId: skill.id,
      expectedDigest: skill.digest,
    });
    await expect(
      f.run(
        { action: "load_skill", agentId: "agent", snapshotId: snapshot!.id, skillId: skill.id },
        f.agent,
      ),
    ).rejects.toThrow("SONG_LEARNING_NOT_FOUND");
    expect(f.result(await f.run(publish), "published").skill.withdrawn).toBe(true);
  });
  it("rejects malformed durable publication without resetting bytes", async () => {
    const f = fixture();
    await f.bind();
    await f.publish();
    f.corrupt();
    const writes = f.persistence.save.mock.calls.length;
    await expect(f.run({ action: "status", agentId: "agent" })).rejects.toThrow(
      "SONG_LEARNING_UNAVAILABLE",
    );
    expect(f.persistence.save).toHaveBeenCalledTimes(writes);
  });
  it("requires an independent authorized canonical model and exact schedule target, with revision conflicts", async () => {
    const f = fixture();
    await f.bind();
    await f.bind({}, 0, "learner");
    const req = {
      action: "configure",
      agentId: "agent",
      expectedRevision: 0,
      learningAgentId: "learner",
      model: { provider: "mock", model: "learning" },
      scheduleId: "schedule",
    };
    await expect(f.run({ ...req, learningAgentId: "agent" })).rejects.toThrow(
      "SONG_LEARNING_DENIED",
    );
    await expect(f.run({ ...req, model: { provider: "mock", model: "wrong" } })).rejects.toThrow(
      "SONG_LEARNING_DENIED",
    );
    await expect(f.run({ ...req, scheduleId: "other" })).rejects.toThrow("SONG_LEARNING_DENIED");
    expect(f.result(await f.run(req), "configuration").configuration.model).toEqual(req.model);
    await expect(f.run(req)).rejects.toThrow("SONG_LEARNING_CONFLICT");
    const status = f.result(await f.run({ action: "status", agentId: "agent" }), "status");
    expect(status.schedule?.enabled).toBe(true);
    expect(
      await f.service.isConfiguredCollector({ ...f.agent, agentId: "learner" }, "learner", "dot"),
    ).toBe(true);
    expect(await f.service.isConfiguredCollector(f.agent, "agent", "dot")).toBe(false);
  });
  it("rechecks authority after asynchronous catalog validation before storing configuration", async () => {
    const f = fixture();
    await f.bind();
    f.validateLearningAgent.mockImplementation(async () => {
      f.revoke();
      return true;
    });
    await expect(
      f.run({
        action: "configure",
        agentId: "agent",
        expectedRevision: 0,
        learningAgentId: "learner",
        model: { provider: "mock", model: "learning" },
        scheduleId: null,
      }),
    ).rejects.toThrow("SONG_LEARNING_DENIED");
    expect(f.persistence.save).not.toHaveBeenCalled();
  });
  it("denies stale owner policy before publication and denies before preparing a provider turn", async () => {
    const f = fixture();
    await f.bind();
    const proposal = await f.proposal();
    f.changePage();
    await expect(
      f.run({
        action: "publish",
        agentId: "agent",
        proposalId: proposal.id,
        expectedDigest: proposal.digest,
      }),
    ).rejects.toThrow("SONG_LEARNING_DENIED");
    await expect(f.service.prepareTurn(f.agent, "agent")).rejects.toThrow("SONG_LEARNING_DENIED");
    expect(f.persistence.save).not.toHaveBeenCalled();
  });
  it("retains owner inspection and skill withdrawal while paused; provider-turn admission still denies", async () => {
    const f = fixture();
    await f.bind();
    const skill = f.result(await f.publish(), "published").skill;
    f.pause();
    expect(
      f.result(await f.run({ action: "status", agentId: "agent" }), "status").skills,
    ).toHaveLength(1);
    expect(
      f.result(
        await f.run({
          action: "withdraw",
          agentId: "agent",
          skillId: skill.id,
          expectedDigest: skill.digest,
        }),
        "published",
      ).skill.withdrawn,
    ).toBe(true);
    await expect(f.service.prepareTurn(f.owner, "agent")).rejects.toThrow("SONG_LEARNING_DENIED");
  });
});
