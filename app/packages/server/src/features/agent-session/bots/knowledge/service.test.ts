import { describe, expect, it, vi } from "vitest";
import type {
  BotKnowledgePolicy,
  BotKnowledgeResult,
  BotResearchDraft,
} from "@getpaseo/protocol/bot-knowledge";
import {
  BotsKnowledgeService,
  type BotsKnowledgeAccess,
  type BotsKnowledgePorts,
  type BotsKnowledgeState,
} from "./index.js";

const enabled: BotKnowledgePolicy = {
  research: true,
  memory: true,
  learning: true,
  skillDelivery: true,
};
const draft: BotResearchDraft = {
  title: "Evidence brief",
  query: "Compare documented behavior",
  brief: "Evidence with limits.",
  sources: [
    {
      title: "Official source",
      url: "https://example.com/docs",
      excerpt: "Bounded source excerpt",
    },
  ],
  status: "complete",
  limitations: ["Reported by agent; no independent browser verification"],
  errorCode: null,
};
function result<T extends BotKnowledgeResult["type"]>(
  value: BotKnowledgeResult,
  type: T,
): Extract<BotKnowledgeResult, { type: T }> {
  expect(value.type).toBe(type);
  return value as Extract<BotKnowledgeResult, { type: T }>;
}
function fixture(overrides: Partial<BotsKnowledgePorts> = {}) {
  const stores = new Map<string, unknown>();
  let counter = 0;
  let time = 100;
  let allowed = true;
  let pageRevision = 1;
  let pageDot = "dot";
  let spaces = ["space"];
  const persistence = {
    load: vi.fn(
      async (owner: string): Promise<unknown> => structuredClone(stores.get(owner) ?? null),
    ),
    save: vi.fn(async (owner: string, state: BotsKnowledgeState) => {
      stores.set(owner, structuredClone(state));
    }),
  };
  const service = new BotsKnowledgeService({
    persistence,
    resolveBinding: async (_access, agentId) => ({
      agentId,
      dotId: pageDot,
      spaceIds: spaces,
      revision: pageRevision,
    }),
    readThreadStamp: async () => ({ epoch: "epoch", sequence: 0 }),
    now: () => ++time,
    newId: () => `new-${++counter}`,
    ...overrides,
  });
  const owner: BotsKnowledgeAccess = {
    ownerId: "owner",
    actor: "owner",
    authorize: async () => allowed,
    authorizeAgent: async (agentId) => ["agent", "second"].includes(agentId),
  };
  const agent: BotsKnowledgeAccess = {
    ownerId: "owner",
    actor: "agent",
    agentId: "agent",
    authorize: async () => allowed,
  };
  const run = (input: unknown, access: BotsKnowledgeAccess | null = owner, signal?: AbortSignal) =>
    service.execute(access, input, signal);
  const bind = (policy = enabled, expectedRevision = 0, agentId = "agent") =>
    run({ action: "bind_policy", agentId, policy, expectedRevision });
  const capture = (requestId = "capture", content = draft, access = agent) =>
    run({ action: "record_research", agentId: "agent", requestId, draft: content }, access);
  const snapshot = async (access = owner, agentId = "agent") =>
    result(await run({ action: "snapshot", agentId }, access), "snapshot").snapshot;
  const propose = (
    captureIds: string[],
    requestId = "propose",
    kind: "memory" | "skill" = "memory",
    content = "Reviewed guidance",
    access = agent,
  ) =>
    run(
      {
        action: "propose_learning",
        agentId: "agent",
        requestId,
        kind,
        title: "Reusable guidance",
        content,
        captureIds,
      },
      access,
    );
  const decide = (proposal: { id: string; digest: string }, decision = "approve", access = owner) =>
    run(
      {
        action: "decide_proposal",
        agentId: "agent",
        proposalId: proposal.id,
        expectedDigest: proposal.digest,
        decision,
      },
      access,
    );
  return {
    service,
    stores,
    persistence,
    owner,
    agent,
    run,
    bind,
    capture,
    snapshot,
    propose,
    decide,
    revoke: () => {
      allowed = false;
    },
    changePage: () => {
      pageRevision++;
    },
    reassign: () => {
      pageDot = "foreign";
    },
    emptyGrant: () => {
      spaces = [];
    },
  };
}

describe("Bot host research and reviewed learning", () => {
  it.each(["title", "text"] as const)(
    "B1: save_memory refuses synthetic credentials in %s before persistence",
    async (field) => {
      const invalidateAgent = vi.fn();
      const f = fixture({ invalidateAgent });
      await f.bind();
      const save = {
        action: "save_memory",
        agentId: "agent",
        memoryId: "safe-note",
        expectedRevision: 0,
        title: "Safe title",
        text: "Safe text",
        enabled: true,
      };
      for (const credential of [
        "password=synthetic-only",
        "sk-test-only-0123456789abcdef",
        "Bearer synthetic-token-0123456789",
      ]) {
        const before = structuredClone(f.stores.get("owner"));
        f.persistence.save.mockClear();
        invalidateAgent.mockClear();
        await expect(f.run({ ...save, [field]: credential })).rejects.toThrow(
          "BOT_KNOWLEDGE_INVALID",
        );
        expect(f.persistence.save).not.toHaveBeenCalled();
        expect(invalidateAgent).not.toHaveBeenCalled();
        expect(f.stores.get("owner")).toEqual(before);
      }
      await f.run(save);
      f.persistence.save.mockClear();
      await expect(
        f.run({
          ...save,
          expectedRevision: 1,
          [field]: "password=synthetic-only",
        }),
      ).rejects.toThrow("BOT_KNOWLEDGE_INVALID");
      expect(f.persistence.save).not.toHaveBeenCalled();
      expect((await f.snapshot()).memories[0]).toMatchObject({
        title: "Safe title",
        text: "Safe text",
        revision: 1,
      });
    },
  );
  it("retires every same-Dot agent before memory creation/edit/toggle/delete writes while excluding other Dots and exact retries", async () => {
    const invalidateAgent = vi.fn();
    const f = fixture({ invalidateAgent });
    await f.bind();
    await f.bind(enabled, 0, "second");
    const state = f.stores.get("owner") as BotsKnowledgeState;
    state.bindings.push({
      ...structuredClone(state.bindings[0]!),
      agentId: "foreign",
      dotId: "other-dot",
    });
    invalidateAgent.mockClear();
    let writes = 0;
    f.persistence.save.mockImplementation(async (owner, next) => {
      expect(invalidateAgent).toHaveBeenCalledTimes(2);
      expect(invalidateAgent).toHaveBeenNthCalledWith(1, "agent");
      expect(invalidateAgent).toHaveBeenNthCalledWith(2, "second");
      expect(invalidateAgent).not.toHaveBeenCalledWith("foreign");
      writes++;
      f.stores.set(owner, structuredClone(next));
    });
    const save = {
      action: "save_memory",
      agentId: "second",
      memoryId: "same-dot-memory",
      expectedRevision: 0,
      title: "Reviewed title",
      text: "Original memory",
      enabled: true,
    };
    const first = result(await f.run(save), "memory").memory;
    expect(first.origin.agentId).toBe("second");
    invalidateAgent.mockClear();
    expect(await f.run(save)).toEqual({ type: "memory", memory: first });
    expect(invalidateAgent).not.toHaveBeenCalled();
    expect(writes).toBe(1);
    await expect(f.run({ ...save, expectedRevision: 7 })).rejects.toThrow("BOT_KNOWLEDGE_CONFLICT");
    expect(invalidateAgent).not.toHaveBeenCalled();
    await f.run({ ...save, agentId: "agent", expectedRevision: 1, text: "Owner replacement" });
    invalidateAgent.mockClear();
    await f.run({ ...save, expectedRevision: 2, text: "Owner replacement", enabled: false });
    invalidateAgent.mockClear();
    const deleted = result(
      await f.run({
        action: "delete_memory",
        agentId: "agent",
        memoryId: save.memoryId,
        expectedRevision: 3,
      }),
      "memory",
    ).memory;
    expect(deleted.deleted).toBe(true);
    invalidateAgent.mockClear();
    await f.run({
      action: "delete_memory",
      agentId: "agent",
      memoryId: save.memoryId,
      expectedRevision: 3,
    });
    expect(invalidateAgent).not.toHaveBeenCalled();
    expect(writes).toBe(4);
  });
  it("synchronously retires research before policy/generation writes and never for rejected reviews", async () => {
    const invalidateAgent = vi.fn();
    const f = fixture({ invalidateAgent });
    await f.bind();
    await f.bind(enabled, 0, "second");
    expect(invalidateAgent.mock.calls.map(([id]) => id)).toEqual(["agent", "second"]);
    invalidateAgent.mockClear();
    f.persistence.save.mockImplementationOnce(async () => {
      expect(invalidateAgent).toHaveBeenCalledWith("agent");
    });
    await f.bind({ ...enabled, research: false }, 1);
    invalidateAgent.mockClear();
    await expect(f.bind(enabled, 9)).rejects.toThrow("BOT_KNOWLEDGE_CONFLICT");
    expect(invalidateAgent).not.toHaveBeenCalled();
    const capture = result(await f.capture(), "capture").capture;
    const proposal = result(await f.propose([capture.id]), "proposal").proposal;
    await f.decide(proposal, "decline");
    const preview = result(
      await f.run({ action: "preview_cleanup", agentId: "agent" }),
      "cleanup-preview",
    ).preview;
    f.persistence.save.mockImplementationOnce(async () => {
      expect(invalidateAgent).toHaveBeenCalledTimes(2);
      expect(invalidateAgent).toHaveBeenNthCalledWith(1, "agent");
      expect(invalidateAgent).toHaveBeenNthCalledWith(2, "second");
    });
    await expect(
      f.run({
        action: "cleanup_closed_records",
        agentId: "agent",
        expectedGeneration: preview.generation,
        expectedDigest: "0".repeat(64),
      }),
    ).rejects.toThrow("BOT_KNOWLEDGE_REVIEW_CHANGED");
    expect(invalidateAgent).not.toHaveBeenCalled();
    await f.run({
      action: "cleanup_closed_records",
      agentId: "agent",
      expectedGeneration: preview.generation,
      expectedDigest: preview.digest,
    });
  });
  it("authenticates before parsing or persistence and isolates owner records", async () => {
    const f = fixture();
    await expect(f.run({ invalid: true }, null)).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
    expect(f.persistence.load).not.toHaveBeenCalled();
    await expect(f.run({ action: "snapshot", agentId: "foreign" })).rejects.toThrow(
      "BOT_KNOWLEDGE_DENIED",
    );
    await f.bind();
    await f.capture();
    expect((await f.snapshot({ ...f.owner, ownerId: "other" })).latestCapture).toBeNull();
  });

  it("defaults off, rejects forged authority fields and keeps agent management unavailable", async () => {
    const f = fixture();
    await expect(f.capture()).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
    await expect(
      f.run({ action: "snapshot", agentId: "agent", ownerId: "foreign" }),
    ).rejects.toThrow("BOT_KNOWLEDGE_INVALID");
    await expect(f.bind(enabled, 0, "foreign")).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
    await expect(
      f.run(
        { action: "bind_policy", agentId: "agent", policy: enabled, expectedRevision: 0 },
        f.agent,
      ),
    ).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
    await f.bind();
    await expect(
      f.run(
        {
          action: "save_memory",
          agentId: "agent",
          memoryId: "m",
          expectedRevision: 0,
          title: "T",
          text: "Text",
          enabled: true,
        },
        f.agent,
      ),
    ).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
    await expect(f.run({ action: "snapshot", agentId: "second" }, f.agent)).rejects.toThrow(
      "BOT_KNOWLEDGE_DENIED",
    );
  });

  it("uses policy CAS and current page bindings; revoked grants cannot be revived by old receipts", async () => {
    const f = fixture();
    await f.bind();
    await expect(f.bind({ ...enabled, memory: false })).rejects.toThrow("BOT_KNOWLEDGE_CONFLICT");
    f.changePage();
    await expect(f.capture()).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
    await f.bind(enabled, 1);
    await f.capture();
    f.emptyGrant();
    await expect(f.bind(enabled, 2)).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
    await expect(f.capture("after-empty")).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
    await f.bind({ research: false, memory: false, learning: false, skillDelivery: false }, 2);
  });

  it("freezes consent and refuses retroactive or unstamped enrollment", async () => {
    const f = fixture();
    const first = result(await f.bind({ ...enabled, learning: false }), "binding").binding;
    const second = result(await f.bind(enabled, 1), "binding").binding;
    expect(second.enrollment).toEqual(first.enrollment);
    expect(second.enrollment.enabled).toBe(false);
    const c = result(await f.capture(), "capture").capture;
    await expect(f.propose([c.id])).rejects.toThrow("BOT_KNOWLEDGE_NOT_ENROLLED");
    const older = fixture({ readThreadStamp: async () => ({ epoch: "old", sequence: 12 }) });
    expect(result(await older.bind(), "binding").binding.enrollment.enabled).toBe(false);
    f.reassign();
    await expect(f.bind(enabled, 2)).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
  });

  it("fails loudly instead of silently skipping enrollment when the host cannot read thread state", async () => {
    const old = fixture({ readThreadStamp: undefined });
    await expect(old.bind()).rejects.toThrow("BOT_KNOWLEDGE_ENROLLMENT_UNAVAILABLE");
    // Nothing was bound, so a retry on an updated host can still enroll a new conversation.
    expect((await old.snapshot()).binding).toBeNull();
    // Learning off needs no stamp and still binds, so an older host keeps research and memory.
    const off = result(await old.bind({ ...enabled, learning: false }), "binding").binding;
    expect(off.enrollment.enabled).toBe(false);
  });

  it("preserves latest capture separately from explicit reusable archive with real source records", async () => {
    const f = fixture();
    await f.bind();
    const c = result(await f.capture(), "capture").capture;
    await f.run({ action: "archive_capture", agentId: "agent", captureId: c.id, archived: true });
    const latest = result(
      await f.capture("next", { ...draft, title: "Later capture" }),
      "capture",
    ).capture;
    const snapshot = await f.snapshot();
    expect(snapshot.latestCapture?.id).toBe(latest.id);
    expect(snapshot.archive.map((row) => row.id)).toEqual([c.id]);
    expect(snapshot.archive[0].draft.sources[0]).toEqual(draft.sources[0]);
    await f.bind(enabled, 0, "second");
    expect((await f.snapshot(f.owner, "second")).latestCapture).toBeNull();
    expect((await f.snapshot(f.owner, "second")).archive[0].id).toBe(c.id);
  });

  it("bounds capture payloads, denies executable/credential URLs and does not fabricate successful research", async () => {
    const f = fixture();
    await f.bind();
    for (const changed of [
      { ...draft, brief: "x".repeat(24001) },
      { ...draft, sources: [] },
      { ...draft, sources: [{ ...draft.sources[0], url: "javascript:alert(1)" }] },
      { ...draft, sources: [{ ...draft.sources[0], url: "https://user:secret@example.com" }] },
      { ...draft, status: "failed", errorCode: null },
    ])
      await expect(f.capture("invalid", changed as BotResearchDraft)).rejects.toThrow(
        "BOT_KNOWLEDGE_INVALID",
      );
    const failed = result(
      await f.capture("failed", {
        ...draft,
        sources: [],
        brief: "",
        status: "failed",
        errorCode: "SEARCH_UNAVAILABLE",
      }),
      "capture",
    ).capture;
    expect(failed.draft.status).toBe("failed");
    const cancelled = result(
      await f.capture("cancelled", {
        ...draft,
        sources: [],
        brief: "",
        status: "cancelled",
        errorCode: "CANCELLED",
      }),
      "capture",
    ).capture;
    await expect(f.propose([cancelled.id])).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
  });

  it("reuses exact capture receipts and denies changed retries without creating duplicates", async () => {
    const f = fixture();
    await f.bind();
    const first = await f.capture();
    expect(await f.capture()).toEqual(first);
    await expect(f.capture("capture", { ...draft, brief: "Changed" })).rejects.toThrow(
      "BOT_KNOWLEDGE_CONFLICT",
    );
    expect((f.stores.get("owner") as BotsKnowledgeState).captures).toHaveLength(1);
  });

  it("keeps memory origins on edits, enforces revisions, and checks current recall/removal", async () => {
    const f = fixture();
    await f.bind();
    const save = {
      action: "save_memory",
      agentId: "agent",
      memoryId: "m",
      expectedRevision: 0,
      title: "T",
      text: "Explicit memory",
      enabled: true,
    };
    const first = result(await f.run(save), "memory").memory;
    const edited = result(
      await f.run({ ...save, expectedRevision: 1, text: "Edited", enabled: false }),
      "memory",
    ).memory;
    expect(edited.origin).toEqual(first.origin);
    expect(edited.origin.method).toBe("explicit-save");
    await expect(f.run({ ...save, expectedRevision: 1 })).rejects.toThrow("BOT_KNOWLEDGE_CONFLICT");
    await expect(
      f.run({ action: "recall_memories", agentId: "agent", memoryIds: ["m"] }, f.agent),
    ).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
    await f.run({ ...save, expectedRevision: 2, text: "Enabled again" });
    expect(
      result(
        await f.run({ action: "recall_memories", agentId: "agent", memoryIds: ["m"] }, f.agent),
        "context",
      ).text,
    ).toContain("Enabled again");
    await f.run({ action: "delete_memory", agentId: "agent", memoryId: "m", expectedRevision: 3 });
    expect((await f.snapshot()).memories).toEqual([]);
    await expect(f.run({ ...save, expectedRevision: 4 })).rejects.toThrow("BOT_KNOWLEDGE_CONFLICT");
  });

  it("recalls this bot's enabled memories by keyword, best match first, and keeps id recall", async () => {
    const f = fixture();
    await f.bind();
    const make = (memoryId: string, title: string, text: string, on = true) =>
      f.run({
        action: "save_memory",
        agentId: "agent",
        memoryId,
        expectedRevision: 0,
        title,
        text,
        enabled: on,
      });
    await make("a", "Sales sheet", "The sales sheet is Q4 Pipeline.");
    await make("b", "Units", "Prefers metric units for sales numbers.");
    await make("c", "Hidden", "sales sheet but paused", false);
    const recall = async (extra: Record<string, unknown>) =>
      result(
        await f.run({ action: "recall_memories", agentId: "agent", ...extra } as never, f.agent),
        "context",
      ).text;
    const text = await recall({ query: "sales sheet" });
    expect(text.indexOf('"id":"a"')).toBeGreaterThan(-1);
    expect(text.indexOf('"id":"a"')).toBeLessThan(text.indexOf('"id":"b"'));
    expect(text).not.toContain('"id":"c"');
    expect(await recall({ query: "zebra" })).toContain("No enabled Bots memory matches");
    expect(await recall({ query: "sales", limit: 1 })).not.toContain('"id":"b"');
    // Exactly one selector, and exact-id recall is unchanged.
    await expect(recall({})).rejects.toThrow("BOT_KNOWLEDGE_INVALID");
    await expect(recall({ query: "x1", memoryIds: ["a"] })).rejects.toThrow(
      "BOT_KNOWLEDGE_INVALID",
    );
    expect(await recall({ memoryIds: ["a"] })).toContain("Explicitly selected");
    await expect(recall({ memoryIds: ["c"] })).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
  });

  it("keyword recall never reaches another bot's memories", async () => {
    const f = fixture();
    await f.bind();
    await f.run({
      action: "save_memory",
      agentId: "agent",
      memoryId: "mine",
      expectedRevision: 0,
      title: "Mine",
      text: "shared pipeline",
      enabled: true,
    });
    const state = f.stores.get("owner") as BotsKnowledgeState;
    const foreign = structuredClone(state.memories[0]!);
    foreign.id = "foreign";
    foreign.text = "foreign pipeline";
    foreign.origin.dotId = "other-dot";
    state.memories.push(foreign);
    const text = result(
      await f.run({ action: "recall_memories", agentId: "agent", query: "pipeline" }, f.agent),
      "context",
    ).text;
    expect(text).toContain('"id":"mine"');
    expect(text).not.toContain("foreign");
  });

  it("captures learning eligibility at capture time rather than applying later consent retroactively", async () => {
    const f = fixture();
    await f.bind();
    await f.bind({ ...enabled, learning: false }, 1);
    const c = result(await f.capture(), "capture").capture;
    expect(c.learningEligible).toBe(false);
    await f.bind(enabled, 2);
    await expect(f.propose([c.id])).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
  });

  it("requires exact evidence and review digest, saves approved memory once, and never revives deletion", async () => {
    const f = fixture();
    await f.bind();
    const c = result(await f.capture(), "capture").capture;
    await expect(f.propose(["missing"])).rejects.toThrow("BOT_KNOWLEDGE_NOT_FOUND");
    const proposal = result(await f.propose([c.id]), "proposal").proposal;
    expect((await f.snapshot()).memories).toEqual([]);
    await expect(f.decide(proposal, "approve", f.agent)).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
    await expect(f.decide({ ...proposal, digest: "0".repeat(64) })).rejects.toThrow(
      "BOT_KNOWLEDGE_REVIEW_CHANGED",
    );
    const saved = result(await f.decide(proposal), "proposal").proposal;
    expect((await f.snapshot()).memories).toHaveLength(1);
    expect(await f.decide(proposal)).toEqual({ type: "proposal", proposal: saved });
    await f.run({
      action: "delete_memory",
      agentId: "agent",
      memoryId: saved.memoryId,
      expectedRevision: 1,
    });
    await f.decide(proposal);
    expect((await f.snapshot()).memories).toEqual([]);
    await expect(f.propose([c.id], "propose", "memory", "Changed")).rejects.toThrow(
      "BOT_KNOWLEDGE_CONFLICT",
    );
  });

  it("retires same-Dot agents when an approved proposal saves a memory, and not when it is declined", async () => {
    const invalidateAgent = vi.fn();
    const f = fixture({ invalidateAgent });
    await f.bind();
    const c = result(await f.capture(), "capture").capture;
    const kept = result(await f.propose([c.id], "one"), "proposal").proposal;
    const dropped = result(
      await f.propose([c.id], "two", "memory", "Other guidance"),
      "proposal",
    ).proposal;
    invalidateAgent.mockClear();
    await f.decide(dropped, "decline");
    expect(invalidateAgent).not.toHaveBeenCalled();
    await f.decide(kept);
    expect(invalidateAgent).toHaveBeenCalledWith("agent");
  });

  it("applies a channel ceiling to the learner's evidence read like every other agent action", async () => {
    const ceiling = { dotId: "dot", spaceIds: ["space"], policy: { ...enabled, memory: false } };
    const narrowed = fixture({ agentCeiling: async () => ceiling });
    await narrowed.bind();
    await expect(narrowed.service.readLearningEvidence(narrowed.agent, "agent")).rejects.toThrow(
      "BOT_KNOWLEDGE_DENIED",
    );
    const matching = fixture({ agentCeiling: async () => ({ ...ceiling, policy: enabled }) });
    await matching.bind();
    await expect(
      matching.service.readLearningEvidence(matching.agent, "agent"),
    ).resolves.toBeDefined();
  });

  it("declines learning without saving and makes the decision immutable", async () => {
    const f = fixture();
    await f.bind();
    const c = result(await f.capture(), "capture").capture;
    const proposal = result(await f.propose([c.id]), "proposal").proposal;
    await f.decide(proposal, "decline");
    await expect(f.decide(proposal)).rejects.toThrow("BOT_KNOWLEDGE_CONFLICT");
    expect((await f.snapshot()).memories).toEqual([]);
  });

  it("applies only approved skills through the existing catalog with revision checks and real receipts", async () => {
    let content = "Original";
    let revision = "a".repeat(64);
    const skills = {
      list: vi.fn(async () => [{ id: "codex:existing", name: "Existing", revision }]),
      read: vi.fn(async () => ({
        id: "codex:existing",
        name: "Existing",
        revision,
        content,
        editable: true,
      })),
      save: vi.fn(
        async (
          _access: BotsKnowledgeAccess,
          _agentId: string,
          _id: string,
          next: string,
          expected: string,
        ) => {
          if (expected !== revision) return { status: "conflict" as const, revision: null };
          content = next;
          revision = "b".repeat(64);
          return { status: "saved" as const, revision };
        },
      ),
    };
    const f = fixture({ skills });
    await f.bind();
    const c = result(await f.capture(), "capture").capture;
    const p = result(
      await f.propose(
        [c.id],
        "skill",
        "skill",
        "---\nname: skill\ndescription: Reviewed skill\n---\nReviewed definition",
      ),
      "proposal",
    ).proposal;
    const apply = {
      action: "apply_skill",
      agentId: "agent",
      proposalId: p.id,
      expectedDigest: p.digest,
      skillId: "codex:existing",
      expectedRevision: revision,
    };
    await expect(f.run(apply)).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
    await f.decide(p);
    expect(skills.save).not.toHaveBeenCalled();
    await expect(f.run({ ...apply, expectedRevision: "c".repeat(64) })).rejects.toThrow(
      "BOT_KNOWLEDGE_CONFLICT",
    );
    const applied = result(await f.run(apply), "proposal").proposal;
    expect(applied.appliedSkill?.revision).toBe("b".repeat(64));
    expect(content).toBe(p.content);
    expect(skills.save).toHaveBeenCalledTimes(1);
    await f.run(apply);
    expect(skills.save).toHaveBeenCalledTimes(1);
  });

  it("refuses late reads after revocation, cancelled work and corrupt storage without overwriting", async () => {
    const f = fixture();
    await f.bind();
    f.persistence.load.mockImplementationOnce(async () => {
      f.revoke();
      return structuredClone(f.stores.get("owner"));
    });
    await expect(f.snapshot()).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
    const cancelled = fixture();
    await cancelled.bind();
    await expect(
      cancelled.run({ action: "snapshot", agentId: "agent" }, cancelled.owner, AbortSignal.abort()),
    ).rejects.toThrow("BOT_KNOWLEDGE_CANCELLED");
    const broken = fixture();
    broken.stores.set("owner", { invalid: true });
    await expect(broken.bind()).rejects.toThrow("BOT_KNOWLEDGE_UNAVAILABLE");
    expect(broken.persistence.save).not.toHaveBeenCalled();
    expect(broken.stores.get("owner")).toEqual({ invalid: true });
  });

  it("recovers full deleted-memory capacity only through explicit preview/review and fences old save identities", async () => {
    const f = fixture();
    await f.bind();
    for (let index = 0; index < 128; index++) {
      await f.run({
        action: "save_memory",
        agentId: "agent",
        memoryId: `memory-${index}`,
        expectedRevision: 0,
        title: "Explicit record",
        text: "Reviewed memory",
        enabled: true,
      });
      await f.run({
        action: "delete_memory",
        agentId: "agent",
        memoryId: `memory-${index}`,
        expectedRevision: 1,
      });
    }
    await expect(
      f.run({
        action: "save_memory",
        agentId: "agent",
        memoryId: "new",
        expectedRevision: 0,
        title: "New",
        text: "Draft retained",
        enabled: true,
      }),
    ).rejects.toThrow("BOT_KNOWLEDGE_LIMIT");
    await expect(f.run({ action: "preview_cleanup", agentId: "agent" }, f.agent)).rejects.toThrow(
      "BOT_KNOWLEDGE_DENIED",
    );
    const preview = result(
      await f.run({ action: "preview_cleanup", agentId: "agent" }),
      "cleanup-preview",
    ).preview;
    expect(preview.memories).toHaveLength(128);
    const cleanup = {
      action: "cleanup_closed_records",
      agentId: "agent",
      expectedGeneration: preview.generation,
      expectedDigest: preview.digest,
    };
    await expect(f.run({ ...cleanup, expectedDigest: "0".repeat(64) })).rejects.toThrow(
      "BOT_KNOWLEDGE_REVIEW_CHANGED",
    );
    const receipt = result(await f.run(cleanup), "cleanup-receipt").receipt;
    expect(receipt.removedMemories).toBe(128);
    expect(receipt.generation).toBe(1);
    expect(await f.run(cleanup)).toEqual({ type: "cleanup-receipt", receipt });
    await expect(
      f.run({
        action: "save_memory",
        agentId: "agent",
        memoryId: "memory-0",
        expectedRevision: 0,
        title: "Explicit record",
        text: "Reviewed memory",
        enabled: true,
      }),
    ).rejects.toThrow("BOT_KNOWLEDGE_RETIRED");
    await f.run({
      action: "save_memory",
      agentId: "agent",
      generation: 1,
      memoryId: "new-reviewed-memory",
      expectedRevision: 0,
      title: "New",
      text: "Explicit replacement after cleanup",
      enabled: true,
    });
    expect((await f.snapshot()).memories.map((row) => row.id)).toEqual(["new-reviewed-memory"]);
  });

  it("recovers declined-proposal capacity without replaying declined or uncertain old proposals", async () => {
    // Each call to now() jumps past the 30-minute run window so only the 128 total bound is reached.
    let jump = 0;
    const f = fixture({ now: () => (jump += 40 * 60 * 1000) });
    await f.bind();
    const capture = result(await f.capture(), "capture").capture;
    for (let index = 0; index < 128; index++) {
      const proposal = result(
        await f.propose([capture.id], `closed-${index}`, "memory", `Closed guidance ${index}`),
        "proposal",
      ).proposal;
      await f.decide(proposal, "decline");
    }
    await expect(
      f.propose([capture.id], "over-limit", "memory", "Over limit guidance"),
    ).rejects.toThrow("BOT_KNOWLEDGE_LIMIT");
    const preview = result(
      await f.run({ action: "preview_cleanup", agentId: "agent" }),
      "cleanup-preview",
    ).preview;
    expect(preview.proposals).toHaveLength(128);
    await f.run({
      action: "cleanup_closed_records",
      agentId: "agent",
      expectedGeneration: preview.generation,
      expectedDigest: preview.digest,
    });
    await expect(f.propose([capture.id], "closed-0")).rejects.toThrow("BOT_KNOWLEDGE_RETIRED");
    const fresh = await f.run(
      {
        action: "propose_learning",
        agentId: "agent",
        generation: 1,
        requestId: "explicit-new-request",
        kind: "memory",
        title: "Reviewed new proposal",
        content: "A new explicitly requested proposal",
        captureIds: [capture.id],
      },
      f.agent,
    );
    expect(result(fresh, "proposal").proposal.decision).toBe("pending");
  });

  it("retains pending reviews, unapplied skill identities, active work and their evidence during cleanup", async () => {
    const f = fixture();
    await f.bind();
    const protectedCapture = result(await f.capture(), "capture").capture;
    const skill = result(
      await f.propose(
        [protectedCapture.id],
        "unknown-skill",
        "skill",
        "Complete reviewed skill draft",
      ),
      "proposal",
    ).proposal;
    await f.decide(skill); // May be awaiting or have an uncertain external application; do not prune it.
    const pending = result(
      await f.propose([protectedCapture.id], "pending-review", "memory", "Pending guidance"),
      "proposal",
    ).proposal;
    const closedCapture = result(await f.capture("closed-capture"), "capture").capture;
    const closedMemory = result(
      await f.propose([closedCapture.id], "approved-memory", "memory", "Approved guidance"),
      "proposal",
    ).proposal;
    const approved = result(await f.decide(closedMemory), "proposal").proposal;
    await f.run({
      action: "delete_memory",
      agentId: "agent",
      memoryId: approved.memoryId,
      expectedRevision: 1,
    });
    await f.run({
      action: "save_memory",
      agentId: "agent",
      memoryId: "active",
      expectedRevision: 0,
      title: "Active memory",
      text: "Keep this current work",
      enabled: true,
    });
    await f.capture("latest");
    const preview = result(
      await f.run({ action: "preview_cleanup", agentId: "agent" }),
      "cleanup-preview",
    ).preview;
    expect(preview.retainedPending).toBe(1);
    expect(preview.retainedUnappliedSkills).toBe(1);
    expect(preview.captures.map((row) => row.id)).toEqual([closedCapture.id]);
    await f.run({
      action: "cleanup_closed_records",
      agentId: "agent",
      expectedGeneration: preview.generation,
      expectedDigest: preview.digest,
    });
    const snapshot = await f.snapshot();
    expect(snapshot.memories.map((row) => row.id)).toEqual(["active"]);
    expect(snapshot.proposals.map((row) => row.id)).toEqual([skill.id, pending.id]);
    expect(
      result(
        await f.run({ action: "read_capture", agentId: "agent", captureId: protectedCapture.id }),
        "capture",
      ).capture,
    ).toEqual(protectedCapture);
    await expect(f.decide(closedMemory)).rejects.toThrow("BOT_KNOWLEDGE_NOT_FOUND");
    await expect(f.capture("closed-capture")).rejects.toThrow("BOT_KNOWLEDGE_RETIRED");
  });
});

describe("Bot skill switches", () => {
  const catalog = [
    { id: "writing", name: "Writing", revision: "a".repeat(64) },
    { id: "review", name: "Review", revision: "b".repeat(64), projectId: "project" },
  ];
  function withSkills() {
    const grantStore = new Map<string, unknown>();
    const read = vi.fn(async (_access, _agent, id: string, projectId?: string) => {
      const row = catalog.find((item) => item.id === id && item.projectId === projectId);
      return row ? { ...row, content: `# ${row.name} text`, editable: true } : null;
    });
    const f = fixture({
      skills: {
        list: async () => structuredClone(catalog),
        read,
        save: async () => ({ status: "saved" as const, revision: null }),
      },
      skillGrants: {
        load: async (owner) => structuredClone(grantStore.get(owner) ?? null),
        save: async (owner, grants) => {
          grantStore.set(owner, structuredClone(grants));
        },
      },
    });
    return { ...f, grantStore, read };
  }
  const list = (f: ReturnType<typeof withSkills>, access = f.owner) =>
    f.run({ action: "list_skill_grants", agentId: "agent" }, access);

  it("starts with every installed skill off", async () => {
    const f = withSkills();
    const listed = result(await list(f), "skill-grants");
    expect(listed.skills.map((row) => [row.id, row.enabled])).toEqual([
      ["writing", false],
      ["review", false],
    ]);
    expect(await f.service.readGrantedSkills(f.owner, "agent")).toEqual([]);
    expect(f.read).not.toHaveBeenCalled();
  });

  it("switches a skill on and off for one Bot only, and delivers only what is on", async () => {
    const f = withSkills();
    const on = result(
      await f.run({
        action: "set_skill_grant",
        agentId: "agent",
        skillId: "writing",
        enabled: true,
      }),
      "skill-grants",
    );
    expect(on.skills.find((row) => row.id === "writing")?.enabled).toBe(true);
    expect(on.skills.find((row) => row.id === "review")?.enabled).toBe(false);
    expect(await f.service.readGrantedSkills(f.owner, "agent")).toEqual([
      { id: "writing", name: "Writing", content: "# Writing text" },
    ]);
    // The switch belongs to the Bot (its page binding), not to the chat: another Bot has none.
    f.reassign();
    expect(await f.service.readGrantedSkills(f.owner, "agent")).toEqual([]);
    expect(result(await list(f), "skill-grants").skills.every((row) => !row.enabled)).toBe(true);
  });

  it("stops using a skill after its text changes until the owner switches it on again", async () => {
    const f = withSkills();
    await f.run({ action: "set_skill_grant", agentId: "agent", skillId: "writing", enabled: true });
    expect(await f.service.readGrantedSkills(f.owner, "agent")).toHaveLength(1);
    f.read.mockResolvedValue({
      ...catalog[0]!,
      content: "# Writing text changed",
      editable: true,
    });
    expect(await f.service.readGrantedSkills(f.owner, "agent")).toEqual([]);
    expect(
      result(await list(f), "skill-grants").skills.find((row) => row.id === "writing"),
    ).toMatchObject({ enabled: true, needsReview: true });
    const approved = result(
      await f.run({
        action: "set_skill_grant",
        agentId: "agent",
        skillId: "writing",
        enabled: true,
      }),
      "skill-grants",
    );
    expect(approved.skills.find((row) => row.id === "writing")?.needsReview).toBeUndefined();
    expect(await f.service.readGrantedSkills(f.owner, "agent")).toEqual([
      { id: "writing", name: "Writing", content: "# Writing text changed" },
    ]);
  });

  it("requires review for a grant saved without an approved version", async () => {
    const f = withSkills();
    f.grantStore.set("owner", {
      version: 1,
      grants: [{ dotId: "dot", skillId: "writing", projectId: null }],
    });
    expect(await f.service.readGrantedSkills(f.owner, "agent")).toEqual([]);
    expect(
      result(await list(f), "skill-grants").skills.find((row) => row.id === "writing"),
    ).toMatchObject({ enabled: true, needsReview: true });
  });

  it("switching off removes the grant, and a project skill is told apart from a global one", async () => {
    const f = withSkills();
    await f.run({
      action: "set_skill_grant",
      agentId: "agent",
      skillId: "review",
      projectId: "project",
      enabled: true,
    });
    expect((await f.service.readGrantedSkills(f.owner, "agent")).map((row) => row.id)).toEqual([
      "review",
    ]);
    // The same id without its project is a different skill: not installed, so it cannot be granted.
    await expect(
      f.run({ action: "set_skill_grant", agentId: "agent", skillId: "review", enabled: true }),
    ).rejects.toThrow("BOT_KNOWLEDGE_NOT_FOUND");
    await f.run({
      action: "set_skill_grant",
      agentId: "agent",
      skillId: "review",
      projectId: "project",
      enabled: false,
    });
    expect(await f.service.readGrantedSkills(f.owner, "agent")).toEqual([]);
  });

  it("refuses a skill that is not installed, and an agent as the caller", async () => {
    const f = withSkills();
    await expect(
      f.run({ action: "set_skill_grant", agentId: "agent", skillId: "missing", enabled: true }),
    ).rejects.toThrow("BOT_KNOWLEDGE_NOT_FOUND");
    await expect(list(f, f.agent)).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
    await expect(
      f.run(
        { action: "set_skill_grant", agentId: "agent", skillId: "writing", enabled: true },
        f.agent,
      ),
    ).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
    expect(f.grantStore.size).toBe(0);
  });

  it("refuses everything when the skill switches are not kept, and when the file cannot be trusted", async () => {
    const none = fixture({
      skills: {
        list: async () => [],
        read: async () => null,
        save: async () => ({ status: "saved" as const, revision: null }),
      },
    });
    await expect(none.run({ action: "list_skill_grants", agentId: "agent" })).rejects.toThrow(
      "BOT_KNOWLEDGE_SKILLS_UNAVAILABLE",
    );
    const f = withSkills();
    f.grantStore.set("owner", { version: 1, grants: [{ dotId: "dot" }] });
    await expect(list(f)).rejects.toThrow("BOT_KNOWLEDGE_UNAVAILABLE");
    await expect(f.service.readGrantedSkills(f.owner, "agent")).rejects.toThrow(
      "BOT_KNOWLEDGE_UNAVAILABLE",
    );
  });

  it("delivers nothing once the person's access is revoked, and leaves out a skill that cannot be read", async () => {
    const f = withSkills();
    await f.run({ action: "set_skill_grant", agentId: "agent", skillId: "writing", enabled: true });
    f.read.mockRejectedValueOnce(new Error("gone"));
    expect(await f.service.readGrantedSkills(f.owner, "agent")).toEqual([]);
    f.revoke();
    await expect(f.service.readGrantedSkills(f.owner, "agent")).rejects.toThrow(
      "BOT_KNOWLEDGE_DENIED",
    );
  });

  it("offers a skill with keywords only when the first message holds one", async () => {
    const f = withSkills();
    await f.run({ action: "set_skill_grant", agentId: "agent", skillId: "writing", enabled: true });
    const set = (triggers: string[]) =>
      f.run({ action: "set_skill_triggers", agentId: "agent", skillId: "writing", triggers });
    const listed = result(await set(["  Refund ", "refund", "invoice"]), "skill-grants");
    expect(listed.skills.find((row) => row.id === "writing")?.triggers).toEqual([
      "Refund",
      "invoice",
    ]);
    // No first message, or one without a keyword: not offered. A match is case-insensitive.
    expect(await f.service.readGrantedSkills(f.owner, "agent")).toEqual([]);
    expect(await f.service.readGrantedSkills(f.owner, "agent", undefined, "hello")).toEqual([]);
    expect(
      await f.service.readGrantedSkills(f.owner, "agent", undefined, "Please REFUND this"),
    ).toHaveLength(1);
    // Switching it on again keeps the keywords; clearing them offers it every turn.
    await f.run({ action: "set_skill_grant", agentId: "agent", skillId: "writing", enabled: true });
    expect(
      await f.service.readGrantedSkills(f.owner, "agent", undefined, "an invoice"),
    ).toHaveLength(1);
    await set([]);
    expect(await f.service.readGrantedSkills(f.owner, "agent")).toHaveLength(1);
  });

  it("sets keywords only on a skill that is on, and only for the owner", async () => {
    const f = withSkills();
    const request = {
      action: "set_skill_triggers",
      agentId: "agent",
      skillId: "writing",
      triggers: ["a1"],
    } as const;
    await expect(f.run(request)).rejects.toThrow("BOT_KNOWLEDGE_NOT_FOUND");
    await f.run({ action: "set_skill_grant", agentId: "agent", skillId: "writing", enabled: true });
    await expect(f.run(request, f.agent)).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
  });

  describe("Bot memory history", () => {
    function withHistory() {
      const store = new Map<string, unknown>();
      const f = fixture({
        memoryHistory: {
          load: async (owner) => structuredClone(store.get(owner) ?? null),
          save: async (owner, state) => {
            store.set(owner, structuredClone(state));
          },
        },
      });
      return { ...f, historyStore: store };
    }
    const history = async (f: ReturnType<typeof withHistory>) =>
      result(await f.run({ action: "list_memory_history", agentId: "agent" }), "memory-history")
        .entries;

    it("records who changed a memory with before and after, and undoes an edit once", async () => {
      const f = withHistory();
      await f.bind();
      await f.run({
        action: "save_memory",
        agentId: "agent",
        memoryId: "memory",
        expectedRevision: 0,
        title: "First title",
        text: "First text",
        enabled: true,
      });
      let entries = await history(f);
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        actor: "owner",
        action: "create",
        before: null,
        after: { title: "First title", text: "First text", enabled: true, deleted: false },
        undoneAt: null,
      });
      await f.run({
        action: "save_memory",
        agentId: "agent",
        memoryId: "memory",
        expectedRevision: 1,
        title: "Second title",
        text: "Second text",
        enabled: true,
      });
      entries = await history(f);
      expect(entries[0]).toMatchObject({
        action: "edit",
        before: { title: "First title", text: "First text" },
        after: { title: "Second title", text: "Second text" },
      });
      await f.run({
        action: "undo_memory_change",
        agentId: "agent",
        historyId: entries[0]!.id,
      });
      expect((await f.snapshot()).memories.find(isTheMemory)).toMatchObject({
        title: "First title",
        text: "First text",
        revision: 3,
      });
      await expect(
        f.run({
          action: "undo_memory_change",
          agentId: "agent",
          historyId: entries[0]!.id,
        }),
      ).rejects.toThrow("BOT_KNOWLEDGE_CONFLICT");
      expect((await history(f))[0]?.undoneAt).not.toBeNull();
    });

    it("undoes a delete and a Bot-approved memory, and refuses stale undo", async () => {
      const f = withHistory();
      await f.bind();
      await f.run({
        action: "save_memory",
        agentId: "agent",
        memoryId: "memory",
        expectedRevision: 0,
        title: "Keep me",
        text: "Useful fact",
        enabled: true,
      });
      await f.run({
        action: "delete_memory",
        agentId: "agent",
        memoryId: "memory",
        expectedRevision: 1,
      });
      let entries = await history(f);
      expect(entries[0]).toMatchObject({
        action: "delete",
        before: { deleted: false },
        after: { deleted: true },
      });
      await f.run({
        action: "undo_memory_change",
        agentId: "agent",
        historyId: entries[0]!.id,
      });
      expect((await f.snapshot()).memories.find(isTheMemory)).toMatchObject({
        title: "Keep me",
        deleted: false,
        enabled: true,
      });
      await f.run({
        action: "save_memory",
        agentId: "agent",
        memoryId: "memory",
        expectedRevision: 3,
        title: "Changed again",
        text: "Newer fact",
        enabled: true,
      });
      entries = await history(f);
      await expect(
        f.run({
          action: "undo_memory_change",
          agentId: "agent",
          historyId: entries[2]!.id,
        }),
      ).rejects.toThrow("BOT_KNOWLEDGE_CONFLICT");
      const c = result(await f.capture(), "capture").capture;
      const proposal = result(await f.propose([c.id]), "proposal").proposal;
      await f.decide(proposal);
      entries = await history(f);
      expect(entries[0]).toMatchObject({ actor: "bot", action: "approve" });
      await expect(
        f.run({ action: "list_memory_history", agentId: "agent" }, f.agent),
      ).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
    });
  });
});

function isTheMemory(row: { id: string }): boolean {
  return row.id === "memory";
}
