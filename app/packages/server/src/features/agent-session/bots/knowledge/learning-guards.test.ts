import { describe, expect, it, vi } from "vitest";
import {
  BotsKnowledgeService,
  type BotsKnowledgeAccess,
  type BotsKnowledgeState,
} from "./index.js";
import {
  LEARNING_EVIDENCE_MAX_BRIEF,
  LEARNING_EVIDENCE_MAX_BYTES,
  LEARNING_PENDING_CAP,
  LEARNING_RUN_PROPOSAL_CAP,
  LEARNING_RUN_WINDOW_MS,
  boundEvidence,
} from "./learning-guards.js";

const policy = { learning: true, research: true, memory: true, skillDelivery: false };

async function fixture() {
  let state: BotsKnowledgeState | null = null;
  let id = 0;
  let time = 1000;
  const owner: BotsKnowledgeAccess = {
    ownerId: "owner",
    actor: "owner",
    authorize: async () => true,
    authorizeAgent: async () => true,
  };
  const viewer: BotsKnowledgeAccess = { ...owner, actor: "owner", authorize: async () => false };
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
      dotId: "dot",
      revision: 1,
      spaceIds: ["space"],
    }),
    readThreadStamp: async () => ({ epoch: "epoch", sequence: 0 }),
    canDistill: vi.fn(async (_a, learner: string, _d, source: string) => {
      return learner === "learner" && source === "source";
    }),
    newId: () => `id-${++id}`,
    now: () => time,
  });
  for (const agentId of ["source", "learner"])
    await service.execute(owner, { action: "bind_policy", agentId, expectedRevision: 0, policy });
  const record = async (requestId: string, brief: string, excerpt = "Evidence") => {
    const captured = await service.execute(access("source"), {
      action: "record_research",
      agentId: "source",
      requestId,
      draft: {
        title: "Evidence",
        query: "Evidence",
        brief,
        status: "complete",
        sources: [{ title: "Docs", url: "https://example.com", excerpt }],
        limitations: [],
        errorCode: null,
      },
    });
    if (captured.type !== "capture") throw Error("fixture");
    await service.execute(owner, {
      action: "archive_capture",
      agentId: "source",
      captureId: captured.capture.id,
      archived: true,
    });
    return captured.capture;
  };
  const propose = (
    captureId: string,
    requestId: string,
    content: string,
    kind: "memory" | "skill" = "memory",
    agentId = "learner",
  ) =>
    service.execute(access(agentId), {
      action: "propose_learning",
      agentId,
      requestId,
      kind,
      title: `Title ${requestId}`,
      content,
      captureIds: [captureId],
    });
  const evidence = () => service.readLearningEvidence(access("learner"), "learner");
  return {
    service,
    owner,
    viewer,
    access,
    record,
    propose,
    evidence,
    advance: (ms: number) => {
      time += ms;
    },
  };
}

describe("learning analyst evidence bounds", () => {
  it("masks credentials and shortens long text in evidence without changing the stored capture", async () => {
    const f = await fixture();
    const secret = "sk-abcdefghijklmnop1234 and password=hunter2hunter2";
    const long = `${secret} ${"x".repeat(LEARNING_EVIDENCE_MAX_BRIEF * 2)}`;
    const capture = await f.record("c1", long, "Bearer abcdefghijklmnopqrstuvwx");
    const read = await f.evidence();
    expect(read.captures).toHaveLength(1);
    const text = JSON.stringify(read.captures);
    expect(text).not.toContain("sk-abcdefghijklmnop1234");
    expect(text).not.toContain("hunter2hunter2");
    expect(text).not.toContain("abcdefghijklmnopqrstuvwx");
    expect(read.captures[0]!.draft.brief.length).toBeLessThanOrEqual(
      LEARNING_EVIDENCE_MAX_BRIEF + 3,
    );
    expect(read.limitations.join(" ")).toMatch(/shortened/);
    expect(read.captures[0]!.id).toBe(capture.id);
    const stored = await f.service.execute(f.owner, { action: "snapshot", agentId: "source" });
    expect(JSON.stringify(stored)).toContain("sk-abcdefghijklmnop1234");
  });

  it("returns at most twelve captures and a bounded total size", () => {
    const base = {
      id: "c",
      requestId: "r",
      digest: "a".repeat(64),
      origin: {},
      archived: true,
      learningEligible: true,
    };
    const many = Array.from({ length: 40 }, (_, index) => ({
      ...base,
      id: `c${index}`,
      draft: {
        title: "t",
        query: "q",
        brief: "b".repeat(LEARNING_EVIDENCE_MAX_BRIEF),
        sources: [],
        status: "complete" as const,
        limitations: [],
        errorCode: null,
      },
    })) as never;
    const bounded = boundEvidence(many);
    expect(bounded.captures.length).toBeLessThanOrEqual(12);
    expect(Buffer.byteLength(JSON.stringify(bounded.captures))).toBeLessThanOrEqual(
      LEARNING_EVIDENCE_MAX_BYTES,
    );
    expect(bounded.truncated).toBe(true);
  });
});

describe("learning analyst proposals", () => {
  it("caps new proposals per run window and allows more in a later run", async () => {
    const f = await fixture();
    const capture = await f.record("c1", "Brief");
    for (let index = 0; index < LEARNING_RUN_PROPOSAL_CAP; index++)
      expect((await f.propose(capture.id, `p${index}`, `Distinct guidance ${index}`)).type).toBe(
        "proposal",
      );
    await expect(f.propose(capture.id, "over", "Distinct guidance over")).rejects.toThrow(
      "SONG_KNOWLEDGE_LIMIT",
    );
    // An exact retry of an accepted proposal is not blocked by the cap.
    expect((await f.propose(capture.id, "p0", "Distinct guidance 0")).type).toBe("proposal");
    f.advance(LEARNING_RUN_WINDOW_MS);
    expect((await f.propose(capture.id, "next-run", "Distinct guidance next")).type).toBe(
      "proposal",
    );
  });

  it("caps unreviewed analyst proposals until the Owner reviews", async () => {
    const f = await fixture();
    const capture = await f.record("c1", "Brief");
    for (let index = 0; index < LEARNING_PENDING_CAP; index++) {
      await f.propose(capture.id, `p${index}`, `Guidance ${index}`);
      f.advance(LEARNING_RUN_WINDOW_MS);
    }
    await expect(f.propose(capture.id, "extra", "Guidance extra")).rejects.toThrow(
      "SONG_KNOWLEDGE_LIMIT",
    );
  });

  it("returns the existing proposal for a repeat, even after the Owner declined it", async () => {
    const f = await fixture();
    const capture = await f.record("c1", "Brief");
    const first = await f.propose(capture.id, "a", "Prefer  short   answers");
    if (first.type !== "proposal") throw Error("fixture");
    const again = await f.propose(capture.id, "b", "prefer short answers");
    expect(again.type === "proposal" && again.proposal.id).toBe(first.proposal.id);
    await f.service.execute(f.owner, {
      action: "decide_proposal",
      agentId: "source",
      proposalId: first.proposal.id,
      expectedDigest: first.proposal.digest,
      decision: "decline",
    });
    const third = await f.propose(capture.id, "c", "PREFER SHORT ANSWERS");
    expect(third.type === "proposal" && third.proposal.decision).toBe("declined");
    const state = (await f.service.execute(f.owner, {
      action: "snapshot",
      agentId: "source",
    })) as { snapshot: { proposals: unknown[] } };
    expect(state.snapshot.proposals).toHaveLength(1);
  });

  it("refuses a memory that an enabled or disabled memory already holds", async () => {
    const f = await fixture();
    const capture = await f.record("c1", "Brief");
    await f.service.execute(f.owner, {
      action: "save_memory",
      agentId: "source",
      memoryId: "m1",
      expectedRevision: 0,
      title: "Existing",
      text: "Use metric units",
      enabled: false,
    });
    await expect(f.propose(capture.id, "dup", "use METRIC units")).rejects.toThrow(
      "SONG_KNOWLEDGE_CONFLICT",
    );
    expect((await f.propose(capture.id, "skill", "use METRIC units", "skill")).type).toBe(
      "proposal",
    );
  });

  it("refuses a proposal that carries a credential", async () => {
    const f = await fixture();
    const capture = await f.record("c1", "Brief");
    await expect(
      f.propose(capture.id, "secret", "Call the API with token=abcdef123456 every time"),
    ).rejects.toThrow("SONG_KNOWLEDGE_INVALID");
  });

  it("leaves memory and proposals unchanged when a proposal is refused", async () => {
    const f = await fixture();
    const capture = await f.record("c1", "Brief");
    await expect(f.propose(capture.id, "secret", "password=hunter2hunter2")).rejects.toThrow();
    const view = (await f.service.execute(f.owner, {
      action: "snapshot",
      agentId: "source",
    })) as { snapshot: { proposals: unknown[]; memories: unknown[] } };
    expect(view.snapshot.proposals).toEqual([]);
    expect(view.snapshot.memories).toEqual([]);
  });
});

describe("direct agent proposals share the analyst guards", () => {
  const reasonOf = async (promise: Promise<unknown>) => {
    try {
      await promise;
    } catch (error) {
      const failure = error as { code?: string; reason?: string };
      return `${failure.code}:${failure.reason}`;
    }
    return "accepted";
  };

  it("limits a Bot proposing from its own captures to the run budget, with a typed reason", async () => {
    const f = await fixture();
    const capture = await f.record("c1", "Brief");
    for (let index = 0; index < LEARNING_RUN_PROPOSAL_CAP; index++)
      expect(
        (await f.propose(capture.id, `d${index}`, `Own guidance ${index}`, "memory", "source"))
          .type,
      ).toBe("proposal");
    expect(
      await reasonOf(f.propose(capture.id, "over", "Own guidance over", "memory", "source")),
    ).toBe("SONG_KNOWLEDGE_LIMIT:run_cap");
    f.advance(LEARNING_RUN_WINDOW_MS);
    expect(
      (await f.propose(capture.id, "later", "Own guidance later", "memory", "source")).type,
    ).toBe("proposal");
  });

  it("limits unreviewed direct proposals with a pending-cap reason", async () => {
    const f = await fixture();
    const capture = await f.record("c1", "Brief");
    for (let index = 0; index < LEARNING_PENDING_CAP; index++) {
      await f.propose(capture.id, `d${index}`, `Own guidance ${index}`, "memory", "source");
      f.advance(LEARNING_RUN_WINDOW_MS);
    }
    expect(
      await reasonOf(f.propose(capture.id, "extra", "Own guidance extra", "memory", "source")),
    ).toBe("SONG_KNOWLEDGE_LIMIT:pending_cap");
  });

  it("returns the existing proposal for a direct repeat instead of adding a second", async () => {
    const f = await fixture();
    const capture = await f.record("c1", "Brief");
    const first = await f.propose(capture.id, "a", "Prefer  short answers", "memory", "source");
    const again = await f.propose(capture.id, "b", "PREFER short answers", "memory", "source");
    if (first.type !== "proposal" || again.type !== "proposal") throw Error("fixture");
    expect(again.proposal.id).toBe(first.proposal.id);
  });

  it("refuses a direct memory proposal equal to an existing memory", async () => {
    const f = await fixture();
    const capture = await f.record("c1", "Brief");
    await f.service.execute(f.owner, {
      action: "save_memory",
      agentId: "source",
      memoryId: "m1",
      expectedRevision: 0,
      title: "Existing",
      text: "Use metric units",
      enabled: true,
    });
    expect(
      await reasonOf(f.propose(capture.id, "dup", "use METRIC units", "memory", "source")),
    ).toBe("SONG_KNOWLEDGE_CONFLICT:undefined");
  });
});

describe("learning analyst authority", () => {
  it("no agent, including the learner, can approve or decline; a denied Owner session cannot either", async () => {
    const f = await fixture();
    const capture = await f.record("c1", "Brief");
    const made = await f.propose(capture.id, "a", "Guidance a");
    if (made.type !== "proposal") throw Error("fixture");
    const decide = (access: BotsKnowledgeAccess) =>
      f.service.execute(access, {
        action: "decide_proposal",
        agentId: "source",
        proposalId: made.proposal.id,
        expectedDigest: made.proposal.digest,
        decision: "approve",
      });
    await expect(decide(f.access("learner"))).rejects.toThrow();
    await expect(decide(f.access("source"))).rejects.toThrow();
    await expect(decide(f.viewer)).rejects.toThrow();
    const view = (await f.service.execute(f.owner, {
      action: "snapshot",
      agentId: "source",
    })) as { snapshot: { proposals: Array<{ decision: string }>; memories: unknown[] } };
    expect(view.snapshot.proposals[0]!.decision).toBe("pending");
    expect(view.snapshot.memories).toEqual([]);
  });
});
