import { describe, expect, it } from "vitest";
import {
  BotsKnowledgeService,
  type BotsKnowledgeAccess,
  type BotsKnowledgeState,
} from "./index.js";
import {
  LEARNING_PENDING_CAP,
  LEARNING_RUN_PROPOSAL_CAP,
  LEARNING_RUN_WINDOW_MS,
  TEACH_BRIEF_MAX,
  TEACH_CAPTURE_MARKER,
} from "./learning-guards.js";

/**
 * Teach a Bot, Stage 8 slice 1. The Owner's teaching reaches a Bot as an ordinary message; the Bot
 * saves it as a capture whose query starts with the marker and proposes from it. These tests pin
 * the host side: credential refusal, bounds, caps, dedupe, no self-approval, Owner-only decisions,
 * and that a refusal leaves memories and proposals exactly as they were.
 */
const policy = { learning: true, research: true, memory: true, skillDelivery: false };
const LIMITATION = "Taught by the Owner; not independently verified.";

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
  const viewer: BotsKnowledgeAccess = { ...owner, authorize: async () => false };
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
    newId: () => `id-${++id}`,
    now: () => time,
  });
  await service.execute(owner, {
    action: "bind_policy",
    agentId: "bot",
    expectedRevision: 0,
    policy,
  });
  const snapshot = async () => {
    const result = await service.execute(owner, { action: "snapshot", agentId: "bot" });
    if (result.type !== "snapshot") throw Error("fixture");
    return result.snapshot;
  };
  const teach = (
    requestId: string,
    brief: string,
    over: { title?: string; query?: string; limitations?: string[] } = {},
  ) =>
    service.execute(access("bot"), {
      action: "record_research",
      agentId: "bot",
      requestId,
      draft: {
        title: over.title ?? "Taught",
        query: over.query ?? `${TEACH_CAPTURE_MARKER}Taught`,
        brief,
        sources: [],
        status: "partial",
        limitations: over.limitations ?? [LIMITATION],
        errorCode: null,
      },
    });
  const capture = async (requestId = "t1", brief = "Always greet customers by first name.") => {
    const made = await teach(requestId, brief);
    if (made.type !== "capture") throw Error("fixture");
    return made.capture;
  };
  const propose = (
    captureId: string,
    requestId: string,
    content: string,
    kind: "memory" | "skill" = "memory",
    title = `Title ${requestId}`,
  ) =>
    service.execute(access("bot"), {
      action: "propose_learning",
      agentId: "bot",
      requestId,
      kind,
      title,
      content,
      captureIds: [captureId],
    });
  return {
    service,
    owner,
    viewer,
    access,
    snapshot,
    teach,
    capture,
    propose,
    advance: (ms: number) => {
      time += ms;
    },
  };
}

describe("Teach a Bot host guards", () => {
  it("keeps the capture marker the app sends", () => {
    expect(TEACH_CAPTURE_MARKER).toBe("Owner teaching: ");
  });

  it("turns a taught capture into a pending proposal and changes no memory until the Owner approves", async () => {
    const f = await fixture();
    const made = await f.capture();
    const proposed = await f.propose(made.id, "p1", "Greet customers by first name.");
    if (proposed.type !== "proposal") throw Error("fixture");
    expect(proposed.proposal.decision).toBe("pending");
    expect((await f.snapshot()).memories).toEqual([]);
    const approved = await f.service.execute(f.owner, {
      action: "decide_proposal",
      agentId: "bot",
      proposalId: proposed.proposal.id,
      expectedDigest: proposed.proposal.digest,
      decision: "approve",
    });
    expect(approved.type === "proposal" && approved.proposal.decision).toBe("approved");
    expect((await f.snapshot()).memories.map((row) => row.text)).toEqual([
      "Greet customers by first name.",
    ]);
  });

  it("refuses credential-shaped teaching and leaves memories, captures and proposals unchanged", async () => {
    const f = await fixture();
    const first = await f.capture();
    const proposal = await f.propose(first.id, "p1", "Keep replies short.");
    const before = JSON.stringify(await f.snapshot());
    for (const secret of [
      "Use password=hunter2hunter2 to log in",
      "Authorization: Bearer abcdefghijklmnopqrstuvwx",
      "key sk-abcdefghijklmnop1234",
      "token: eyJhbGciOiJIUzI1.eyJzdWIiOiIxMjM0NTY.abcdef",
    ])
      await expect(f.teach(`s-${secret.length}`, secret)).rejects.toThrow("SONG_KNOWLEDGE_INVALID");
    // A secret hidden in the title, query, limitations or a source is refused too.
    await expect(f.teach("s-title", "fine", { title: "api_key=abcdefghijklmnop" })).rejects.toThrow(
      "SONG_KNOWLEDGE_INVALID",
    );
    await expect(
      f.teach("s-query", "fine", { query: `${TEACH_CAPTURE_MARKER}token=abcdefghijkl` }),
    ).rejects.toThrow("SONG_KNOWLEDGE_INVALID");
    await expect(
      f.teach("s-limit", "fine", { limitations: ["password: swordfishswordfish"] }),
    ).rejects.toThrow("SONG_KNOWLEDGE_INVALID");
    expect(JSON.stringify(await f.snapshot())).toBe(before);
    expect(proposal.type).toBe("proposal");
  });

  it("refuses a credential in a taught proposal and keeps the queue and memories as they were", async () => {
    const f = await fixture();
    const made = await f.capture();
    const before = JSON.stringify(await f.snapshot());
    await expect(f.propose(made.id, "p1", "Log in with password=hunter2hunter2")).rejects.toThrow(
      "SONG_KNOWLEDGE_INVALID",
    );
    await expect(
      f.propose(made.id, "p2", "Fine content", "memory", "Bearer abcdefghijklmnopqrstuvwx"),
    ).rejects.toThrow("SONG_KNOWLEDGE_INVALID");
    expect(JSON.stringify(await f.snapshot())).toBe(before);
    expect((await f.snapshot()).proposals).toEqual([]);
    expect((await f.snapshot()).memories).toEqual([]);
  });

  it("bounds the teaching text the host will keep", async () => {
    const f = await fixture();
    const before = JSON.stringify(await f.snapshot());
    await expect(f.teach("long", "x".repeat(TEACH_BRIEF_MAX + 1))).rejects.toThrow(
      "SONG_KNOWLEDGE_INVALID",
    );
    expect(JSON.stringify(await f.snapshot())).toBe(before);
    const ok = await f.teach("edge", "x".repeat(TEACH_BRIEF_MAX));
    expect(ok.type).toBe("capture");
  });

  it("caps proposals per teaching window and while unreviewed, and a retry is not blocked", async () => {
    const f = await fixture();
    const made = await f.capture();
    for (let index = 0; index < LEARNING_RUN_PROPOSAL_CAP; index++)
      expect((await f.propose(made.id, `p${index}`, `Distinct guidance ${index}`)).type).toBe(
        "proposal",
      );
    await expect(f.propose(made.id, "over", "Distinct guidance over")).rejects.toThrow(
      "SONG_KNOWLEDGE_LIMIT",
    );
    expect((await f.propose(made.id, "p0", "Distinct guidance 0")).type).toBe("proposal");
    expect((await f.snapshot()).proposals).toHaveLength(LEARNING_RUN_PROPOSAL_CAP);
    for (let index = LEARNING_RUN_PROPOSAL_CAP; index < LEARNING_PENDING_CAP; index++) {
      f.advance(LEARNING_RUN_WINDOW_MS);
      await f.propose(made.id, `q${index}`, `Another guidance ${index}`);
    }
    f.advance(LEARNING_RUN_WINDOW_MS);
    await expect(f.propose(made.id, "extra", "One more guidance")).rejects.toThrow(
      "SONG_KNOWLEDGE_LIMIT",
    );
  });

  it("returns the existing proposal for a repeat and refuses a memory the Owner already has", async () => {
    const f = await fixture();
    const made = await f.capture();
    const first = await f.propose(made.id, "a", "Prefer  short   answers");
    if (first.type !== "proposal") throw Error("fixture");
    const again = await f.propose(made.id, "b", "prefer short answers");
    expect(again.type === "proposal" && again.proposal.id).toBe(first.proposal.id);
    expect((await f.snapshot()).proposals).toHaveLength(1);
    await f.service.execute(f.owner, {
      action: "save_memory",
      agentId: "bot",
      memoryId: "m1",
      expectedRevision: 0,
      title: "Tone",
      text: "Always say thanks",
      enabled: true,
    });
    const before = JSON.stringify(await f.snapshot());
    await expect(f.propose(made.id, "c", "Always say   THANKS")).rejects.toThrow(
      "SONG_KNOWLEDGE_CONFLICT",
    );
    expect(JSON.stringify(await f.snapshot())).toBe(before);
  });

  it("denies the Bot, a Viewer and any other agent the decision, even for its own taught proposal", async () => {
    const f = await fixture();
    const made = await f.capture();
    const proposed = await f.propose(made.id, "p1", "Greet customers by first name.");
    if (proposed.type !== "proposal") throw Error("fixture");
    const decide = (access: BotsKnowledgeAccess) =>
      f.service.execute(access, {
        action: "decide_proposal",
        agentId: "bot",
        proposalId: proposed.proposal.id,
        expectedDigest: proposed.proposal.digest,
        decision: "approve",
      });
    // The Bot that proposed it, standing in for an unattended (scheduled) run of that Bot.
    await expect(decide(f.access("bot"))).rejects.toThrow("SONG_KNOWLEDGE_DENIED");
    await expect(decide(f.access("someone-else"))).rejects.toThrow("SONG_KNOWLEDGE_DENIED");
    await expect(decide(f.viewer)).rejects.toThrow("SONG_KNOWLEDGE_DENIED");
    const after = await f.snapshot();
    expect(after.proposals[0]?.decision).toBe("pending");
    expect(after.memories).toEqual([]);
  });

  it("gives a Viewer no read of teaching, no record and no archive", async () => {
    const f = await fixture();
    const made = await f.capture();
    await expect(
      f.service.execute(f.viewer, { action: "snapshot", agentId: "bot" }),
    ).rejects.toThrow("SONG_KNOWLEDGE_DENIED");
    await expect(
      f.service.execute(f.viewer, { action: "read_capture", agentId: "bot", captureId: made.id }),
    ).rejects.toThrow("SONG_KNOWLEDGE_DENIED");
    // A Bot cannot archive its own teaching into the shared archive either; only the Owner can.
    await expect(
      f.service.execute(f.access("bot"), {
        action: "archive_capture",
        agentId: "bot",
        captureId: made.id,
        archived: true,
      }),
    ).rejects.toThrow("SONG_KNOWLEDGE_DENIED");
    expect((await f.snapshot()).archive).toEqual([]);
  });

  it("holds an ordinary Bot proposing from its own work to the same run budget", async () => {
    const f = await fixture();
    const own = await f.service.execute(f.access("bot"), {
      action: "record_research",
      agentId: "bot",
      requestId: "r1",
      draft: {
        title: "Own work",
        query: "Own work",
        brief: "Brief",
        sources: [{ title: "Docs", url: "https://example.com", excerpt: "x" }],
        status: "complete",
        limitations: [],
        errorCode: null,
      },
    });
    if (own.type !== "capture") throw Error("fixture");
    for (let index = 0; index < LEARNING_RUN_PROPOSAL_CAP; index++)
      expect((await f.propose(own.capture.id, `o${index}`, `Own guidance ${index}`)).type).toBe(
        "proposal",
      );
    await expect(f.propose(own.capture.id, "over", "Own guidance over")).rejects.toThrow(
      "SONG_KNOWLEDGE_LIMIT",
    );
  });
});
