import { describe, expect, it, vi } from "vitest";
import { BotsPagesService, type BotsPagesAccess, type BotsPagesPersistence } from "./index.js";
import type { SongPagesResult } from "@getpaseo/protocol/song-pages";

function fixture(extra: Partial<ConstructorParameters<typeof BotsPagesService>[0]> = {}) {
  const stores = new Map<string, unknown>();
  const persistence: BotsPagesPersistence = {
    load: vi.fn(async (owner) => structuredClone(stores.get(owner) ?? null)),
    save: vi.fn(async (owner, state) => {
      stores.set(owner, structuredClone(state));
    }),
  };
  let next = 0;
  const service = new BotsPagesService({
    persistence,
    now: () => 100,
    newId: () => `generated-${++next}`,
    ...extra,
  });
  const owner: BotsPagesAccess = {
    ownerId: "owner",
    actor: "owner",
    authorize: async () => true,
    authorizeAgent: async (id) => ["agent", "other"].includes(id),
  };
  const agent: BotsPagesAccess = {
    ownerId: "owner",
    actor: "agent",
    agentId: "agent",
    authorize: async () => true,
  };
  const run = (request: unknown, access: BotsPagesAccess | null = owner, signal?: AbortSignal) =>
    service.execute(access, request, signal);
  const link = (spaceId = "space") =>
    run({ action: "link_space", spaceId, name: "Space", description: "" });
  const bind = (
    spaceIds = ["space"],
    expectedRevision = 0,
    mode: "read" | "write" = "write",
    agentId = "agent",
  ) =>
    run({
      action: "bind_agent",
      agentId,
      dotId: "dot",
      spaceIds,
      defaultSpaceId: spaceIds[0] ?? null,
      mode,
      expectedRevision,
    });
  const create = (pageId = "page", parentId: string | null = null, access = owner) =>
    run(
      {
        action: "create_page",
        requestId: `create-${pageId}`,
        pageId,
        spaceId: "space",
        parentId,
        title: pageId,
        content: "Original",
      },
      access,
    );
  const propose = (requestId = "proposal", access = agent, text = "Reviewed text") =>
    run(
      {
        action: "propose_page",
        requestId,
        spaceId: "space",
        title: "Review",
        content: text,
        parentId: null,
      },
      access,
    );
  return { service, stores, persistence, owner, agent, run, link, bind, create, propose };
}
function as<T extends SongPagesResult["type"]>(
  result: SongPagesResult,
  type: T,
): Extract<SongPagesResult, { type: T }> {
  expect(result.type).toBe(type);
  return result as Extract<SongPagesResult, { type: T }>;
}
function gate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

describe("Music opt-in host pages", () => {
  it("links an empty Space without importing device pages or granting agents; isolates owners", async () => {
    const f = fixture();
    await f.link();
    expect(as(await f.run({ action: "list_pages", spaceId: "space" }), "pages").pages).toEqual([]);
    expect(as(await f.run({ action: "list_spaces" }, f.agent), "spaces").spaces).toEqual([]);
    expect(
      as(await f.run({ action: "list_spaces" }, { ...f.owner, ownerId: "different" }), "spaces")
        .spaces,
    ).toEqual([]);
    await expect(f.create("page", null, f.agent)).rejects.toThrow("SONG_PAGES_DENIED");
  });

  it("checks authority before parsing or storage; rejects oversized/forged fields and cancellation", async () => {
    const f = fixture();
    await expect(f.run({ arbitrary: true }, null)).rejects.toThrow("SONG_PAGES_DENIED");
    expect(f.persistence.load).not.toHaveBeenCalled();
    await expect(f.run({ action: "list_spaces", ownerId: "other" })).rejects.toThrow(
      "SONG_PAGES_INVALID",
    );
    await f.link();
    await expect(
      f.run({
        action: "create_page",
        requestId: "r",
        spaceId: "space",
        title: "T",
        content: "x".repeat(100001),
        parentId: null,
      }),
    ).rejects.toThrow("SONG_PAGES_INVALID");
    await expect(f.run({ action: "list_spaces" }, f.owner, AbortSignal.abort())).rejects.toThrow(
      "SONG_PAGES_CANCELLED",
    );
  });

  it("checks canonical agent authority for grants; uses CAS, exact grants and independent default", async () => {
    const f = fixture();
    await f.link();
    await f.link("second");
    await expect(
      f.run({
        action: "bind_agent",
        agentId: "foreign",
        dotId: "dot",
        spaceIds: ["space"],
        defaultSpaceId: "space",
        mode: "write",
        expectedRevision: 0,
      }),
    ).rejects.toThrow("SONG_PAGES_DENIED");
    await expect(
      f.run({
        action: "bind_agent",
        agentId: "agent",
        dotId: "dot",
        spaceIds: ["space"],
        defaultSpaceId: "second",
        mode: "write",
        expectedRevision: 0,
      }),
    ).rejects.toThrow("SONG_PAGES_INVALID");
    await f.bind(["space", "second"]);
    expect(await f.service.defaultSpace(f.agent)).toBe("space");
    expect(as(await f.run({ action: "list_spaces" }, f.agent), "spaces").spaces).toHaveLength(2);
    await expect(f.bind()).rejects.toThrow("SONG_PAGES_CONFLICT");
    await f.bind([], 1);
    await expect(f.run({ action: "list_pages", spaceId: "space" }, f.agent)).rejects.toThrow(
      "SONG_PAGES_DENIED",
    );
    await expect(f.service.defaultSpace(f.agent)).rejects.toThrow("SONG_PAGES_DENIED");
  });

  it("read-only grants list/read but cannot write or propose; agents cannot manage grants or decisions", async () => {
    const f = fixture();
    await f.link();
    await f.create();
    await f.bind(["space"], 0, "read");
    const page = as(
      await f.run({ action: "read_page", spaceId: "space", pageId: "page" }, f.agent),
      "page",
    ).page;
    expect(page.content).toBe("Original");
    expect(
      as(await f.run({ action: "list_pages", spaceId: "space" }, f.agent), "pages").pages[0],
    ).not.toHaveProperty("content");
    await expect(f.create("second", null, f.agent)).rejects.toThrow("SONG_PAGES_DENIED");
    await expect(f.propose()).rejects.toThrow("SONG_PAGES_DENIED");
    for (const request of [
      { action: "list_bindings" },
      { action: "link_space", spaceId: "x", name: "x", description: "" },
    ])
      await expect(f.run(request, f.agent)).rejects.toThrow("SONG_PAGES_DENIED");
  });

  it("records the latest agent editor as the page's source chat; an owner edit keeps it", async () => {
    const f = fixture();
    await f.link();
    await f.bind();
    await f.bind(["space"], 0, "write", "other");
    await f.create("page", null, f.agent);
    const read = async () =>
      as(await f.run({ action: "read_page", spaceId: "space", pageId: "page" }), "page").page;
    expect((await read()).source).toMatchObject({ agentId: "agent", kind: "agent" });
    const otherAccess: BotsPagesAccess = { ...f.agent, agentId: "other" };
    const edit = (requestId: string, expectedRevision: number, access: BotsPagesAccess) =>
      f.run(
        {
          action: "edit_page",
          requestId,
          spaceId: "space",
          pageId: "page",
          expectedRevision,
          title: "T",
          content: requestId,
          parentId: null,
        },
        access,
      );
    await edit("by-other", 1, otherAccess);
    expect((await read()).source).toMatchObject({ agentId: "other", kind: "agent" });
    await edit("by-owner", 2, f.owner);
    expect((await read()).source).toMatchObject({ agentId: "other" });
  });

  it("preserves revisions, rejects stale edits and prevents parent cycles and cross-Space parents", async () => {
    const f = fixture();
    await f.link();
    await f.link("second");
    await f.create();
    await f.create("child", "page");
    const edit = {
      action: "edit_page",
      requestId: "edit",
      spaceId: "space",
      pageId: "page",
      expectedRevision: 1,
      title: "Changed",
      content: "Draft",
      parentId: null,
    };
    await f.run(edit);
    await expect(f.run({ ...edit, requestId: "stale", content: "Lost" })).rejects.toThrow(
      "SONG_PAGES_CONFLICT",
    );
    await expect(
      f.run({ ...edit, requestId: "cycle", expectedRevision: 2, parentId: "child" }),
    ).rejects.toThrow("SONG_PAGES_INVALID");
    await expect(
      f.run({
        action: "create_page",
        requestId: "cross",
        spaceId: "second",
        title: "Cross",
        content: "",
        parentId: "page",
      }),
    ).rejects.toThrow("SONG_PAGES_INVALID");
    expect(
      as(await f.run({ action: "read_page", spaceId: "space", pageId: "page" }), "page").page,
    ).toMatchObject({ content: "Draft", revision: 2 });
  });

  it("recovers identical mutation receipts without duplicate writes, including after deletion", async () => {
    const f = fixture();
    await f.link();
    const first = await f.create();
    expect(await f.create()).toEqual(first);
    await expect(
      f.run({
        action: "create_page",
        requestId: "create-page",
        pageId: "page",
        spaceId: "space",
        parentId: null,
        title: "page",
        content: "Different",
      }),
    ).rejects.toThrow("SONG_PAGES_CONFLICT");
    await f.create("child", "page");
    const remove = {
      action: "delete_page",
      requestId: "delete",
      spaceId: "space",
      pageId: "page",
      expectedRevision: 1,
    };
    await f.run(remove);
    expect(as(await f.create(), "receipt").receipt.deleted).toBe(true);
    expect(as(await f.run(remove), "receipt").receipt.deleted).toBe(true);
    expect(
      as(await f.run({ action: "read_page", spaceId: "space", pageId: "child" }), "page").page,
    ).toMatchObject({ parentId: null, revision: 2 });
    await expect(
      f.run({
        action: "create_page",
        requestId: "resurrect",
        pageId: "page",
        spaceId: "space",
        parentId: null,
        title: "page",
        content: "",
      }),
    ).rejects.toThrow("SONG_PAGES_CONFLICT");
  });

  it("creates nothing before exact review, saves once and retains saved-then-deleted receipts", async () => {
    const f = fixture();
    await f.link();
    await f.bind();
    const review = as(await f.propose(), "review").review;
    expect(review).toMatchObject({
      decision: "pending",
      pageId: null,
      source: { agentId: "agent", kind: "agent" },
    });
    expect(as(await f.run({ action: "list_pages", spaceId: "space" }), "pages").pages).toHaveLength(
      0,
    );
    expect(await f.propose()).toEqual({ type: "review", review });
    await expect(f.propose("proposal", f.agent, "Changed after review")).rejects.toThrow(
      "SONG_PAGES_REVIEW_CHANGED",
    );
    const decision = {
      action: "decide_review",
      reviewId: review.id,
      expectedDigest: review.digest,
      decision: "approve",
    };
    await expect(f.run(decision, f.agent)).rejects.toThrow("SONG_PAGES_DENIED");
    await expect(f.run({ ...decision, expectedDigest: "0".repeat(64) })).rejects.toThrow(
      "SONG_PAGES_REVIEW_CHANGED",
    );
    const saved = as(await f.run(decision), "review").review;
    expect(saved.decision).toBe("approved");
    expect(await f.run(decision)).toEqual({ type: "review", review: saved });
    await f.run({
      action: "delete_page",
      requestId: "delete",
      pageId: saved.pageId,
      spaceId: "space",
      expectedRevision: 1,
    });
    expect(as(await f.run(decision), "review").review).toMatchObject({
      decision: "approved",
      deleted: true,
      pageId: saved.pageId,
    });
    expect(as(await f.run({ action: "list_pages", spaceId: "space" }), "pages").pages).toHaveLength(
      0,
    );
  });

  it("declines terminally, blocks foreign review lookup and denies approval after grant revocation", async () => {
    const f = fixture();
    await f.link();
    await f.bind();
    await f.bind(["space"], 0, "write", "other");
    const review = as(await f.propose(), "review").review;
    const foreign = { ...f.agent, agentId: "other" };
    await expect(f.run({ action: "get_review", reviewId: review.id }, foreign)).rejects.toThrow(
      "SONG_PAGES_NOT_FOUND",
    );
    const decide = {
      action: "decide_review",
      reviewId: review.id,
      expectedDigest: review.digest,
      decision: "decline",
    };
    expect(as(await f.run(decide), "review").review.decision).toBe("declined");
    expect(as(await f.run(decide), "review").review.decision).toBe("declined");
    await expect(f.run({ ...decide, decision: "approve" })).rejects.toThrow("SONG_PAGES_CONFLICT");
    const pending = as(await f.propose("pending"), "review").review;
    await f.bind([], 1);
    await expect(
      f.run({
        action: "decide_review",
        reviewId: pending.id,
        expectedDigest: pending.digest,
        decision: "approve",
      }),
    ).rejects.toThrow("SONG_PAGES_DENIED");
  });

  it("exports only persisted canonical user/assistant text into review and recovers exact snapshots", async () => {
    const history = vi.fn(async () => ({
      epoch: "epoch",
      sequence: 8,
      messages: [
        { role: "system", text: "Private" },
        { role: "user", text: "Question" },
        { role: "assistant", text: "Answer" },
        { role: "tool", text: "Secret" },
      ],
    }));
    const f = fixture({ readConversation: history });
    await f.link();
    const request = {
      action: "export_conversation",
      requestId: "export",
      agentId: "agent",
      spaceId: "space",
      title: "Conversation",
      parentId: null,
    };
    const review = as(await f.run(request), "review").review;
    expect(review.draft.content).toBe("## You\n\nQuestion\n\n## Assistant\n\nAnswer");
    expect(review.source).toEqual({
      agentId: "agent",
      kind: "conversation-export",
      epoch: "epoch",
      sequence: 8,
    });
    expect(await f.run(request)).toEqual({ type: "review", review });
    expect(history).toHaveBeenCalledTimes(1);
    await expect(f.run({ ...request, title: "Changed" })).rejects.toThrow(
      "SONG_PAGES_REVIEW_CHANGED",
    );
    await expect(f.run({ ...request, requestId: "foreign", agentId: "foreign" })).rejects.toThrow(
      "SONG_PAGES_DENIED",
    );
  });

  it("rejects empty/oversized history and fences revoked/cancelled async responses", async () => {
    for (const messages of [[], [{ role: "assistant", text: "x".repeat(100001) }]]) {
      const f = fixture({ readConversation: async () => ({ epoch: "e", sequence: 1, messages }) });
      await f.link();
      await expect(
        f.run({
          action: "export_conversation",
          requestId: "e",
          agentId: "agent",
          spaceId: "space",
          title: "T",
          parentId: null,
        }),
      ).rejects.toThrow(messages.length ? "SONG_PAGES_LIMIT" : "SONG_PAGES_EMPTY_HISTORY");
    }
    let allowed = true;
    const f = fixture({
      readConversation: async () => {
        allowed = false;
        return { epoch: "e", sequence: 1, messages: [{ role: "assistant", text: "Late" }] };
      },
    });
    await f.link();
    f.owner.authorize = async () => allowed;
    await expect(
      f.run({
        action: "export_conversation",
        requestId: "e",
        agentId: "agent",
        spaceId: "space",
        title: "T",
        parentId: null,
      }),
    ).rejects.toThrow("SONG_PAGES_DENIED");
    allowed = true;
    expect(
      as(await f.run({ action: "list_reviews", spaceId: "space" }), "reviews").reviews,
    ).toHaveLength(0);
  });

  it("rechecks authority after storage reads and preserves corrupt state instead of resetting", async () => {
    const f = fixture();
    await f.link();
    let allowed = true;
    f.owner.authorize = async () => allowed;
    const originalLoad = f.persistence.load;
    f.persistence.load = async (owner) => {
      const value = await originalLoad(owner);
      allowed = false;
      return value;
    };
    await expect(f.run({ action: "list_spaces" })).rejects.toThrow("SONG_PAGES_DENIED");
    allowed = true;
    f.persistence.load = originalLoad;
    f.stores.set("owner", { version: 1, pages: "broken" });
    await expect(f.link()).rejects.toThrow("SONG_PAGES_UNAVAILABLE");
    expect(f.stores.get("owner")).toEqual({ version: 1, pages: "broken" });
  });

  it("recovers an unknown write outcome from durable receipt without replaying creation", async () => {
    const f = fixture();
    await f.link();
    const save = f.persistence.save;
    f.persistence.save = async (owner, state) => {
      await save(owner, state);
      throw new Error("Unknown outcome");
    };
    await expect(f.create()).rejects.toThrow("SONG_PAGES_UNAVAILABLE");
    f.persistence.save = save;
    expect(as(await f.create(), "receipt").receipt.kind).toBe("created");
    expect(as(await f.run({ action: "list_pages", spaceId: "space" }), "pages").pages).toHaveLength(
      1,
    );
  });

  it.each([
    { kind: "page", grants: [] as string[] },
    { kind: "page", grants: ["space"] },
    { kind: "review", grants: [] as string[] },
    { kind: "review", grants: ["space"] },
  ])(
    "denies outgoing $kind when a binding replacement commits during the final host authorization ($grants)",
    async ({ kind, grants }) => {
      const f = fixture();
      await f.link();
      await f.bind();
      await f.create();
      const review = as(await f.propose(), "review").review;
      const reached = gate();
      const resume = gate();
      let checks = 0;
      f.agent.authorize = async () => {
        // Read checks: admission, loaded state, pre-delivery inside lane, final host check outside lane.
        if (++checks === 4) {
          reached.release();
          await resume.promise;
        }
        return true;
      };
      const request =
        kind === "page"
          ? { action: "read_page", spaceId: "space", pageId: "page" }
          : { action: "get_review", reviewId: review.id };
      const pending = f.run(request, f.agent).then(
        (result) => ({ result }),
        (error: unknown) => ({ error }),
      );
      await reached.promise;
      await f.bind(grants, 1);
      resume.release();
      expect(await pending).toMatchObject({ error: { code: "SONG_PAGES_DENIED" } });
    },
  );

  it("permits final-authorize delivery when the admitted binding stays unchanged", async () => {
    const f = fixture();
    await f.link();
    await f.bind();
    await f.create();
    const reached = gate();
    const resume = gate();
    let checks = 0;
    f.agent.authorize = async () => {
      if (++checks === 4) {
        reached.release();
        await resume.promise;
      }
      return true;
    };
    const pending = f.run({ action: "read_page", spaceId: "space", pageId: "page" }, f.agent);
    await reached.promise;
    resume.release();
    expect(await pending).toMatchObject({ type: "page", page: { content: "Original" } });
  });

  it("denies the captured response even when replacement committed but its write acknowledgement was lost", async () => {
    const f = fixture();
    await f.link();
    await f.bind();
    await f.create();
    const reached = gate();
    const resume = gate();
    let checks = 0;
    f.agent.authorize = async () => {
      if (++checks === 4) {
        reached.release();
        await resume.promise;
      }
      return true;
    };
    const pending = f.run({ action: "read_page", spaceId: "space", pageId: "page" }, f.agent).then(
      (result) => ({ result }),
      (error: unknown) => ({ error }),
    );
    await reached.promise;
    const save = f.persistence.save;
    f.persistence.save = async (owner, state) => {
      await save(owner, state);
      throw new Error("Binding write response lost");
    };
    await expect(f.bind([], 1)).rejects.toThrow("SONG_PAGES_UNAVAILABLE");
    f.persistence.save = save;
    resume.release();
    expect(await pending).toMatchObject({ error: { code: "SONG_PAGES_DENIED" } });
  });

  it("denies stale mutation delivery after final-authorize revocation but recovers the exact committed receipt", async () => {
    const f = fixture();
    await f.link();
    await f.bind();
    const reached = gate();
    const resume = gate();
    let checks = 0;
    f.agent.authorize = async () => {
      // A mutation additionally checks authority after its durable commit.
      if (++checks === 5) {
        reached.release();
        await resume.promise;
      }
      return true;
    };
    const pending = f.create("committed", null, f.agent).then(
      (result) => ({ result }),
      (error: unknown) => ({ error }),
    );
    await reached.promise;
    await f.bind([], 1);
    resume.release();
    expect(await pending).toMatchObject({ error: { code: "SONG_PAGES_DENIED" } });
    f.agent.authorize = async () => true;
    await f.bind(["space"], 2);
    expect(await f.create("committed", null, f.agent)).toMatchObject({
      type: "receipt",
      receipt: { requestId: "create-committed", pageId: "committed" },
    });
    expect(as(await f.run({ action: "list_pages", spaceId: "space" }), "pages").pages).toHaveLength(
      1,
    );
  });

  it.each(["approve", "decline"] as const)(
    "recovers active terminal %s from immutable original source after same-Space rebind",
    async (decision) => {
      const f = fixture();
      await f.link();
      await f.bind();
      const review = as(await f.propose(), "review").review;
      const outcome = await f.run({
        action: "decide_review",
        reviewId: review.id,
        expectedDigest: review.digest,
        decision,
      });
      await f.bind(["space"], 1);
      expect(await f.propose()).toEqual(outcome);
      expect(await f.service.waitForReview(f.agent, review.id, review.digest)).toEqual(
        as(outcome, "review").review,
      );
      await expect(f.propose("proposal", f.agent, "Changed draft")).rejects.toThrow(
        "SONG_PAGES_REVIEW_CHANGED",
      );
      await f.bind(["space"], 0, "write", "other");
      await expect(f.propose("proposal", { ...f.agent, agentId: "other" })).rejects.toThrow(
        "SONG_PAGES_DENIED",
      );
      await f.run({
        action: "bind_agent",
        agentId: "agent",
        dotId: "different-dot",
        spaceIds: ["space"],
        defaultSpaceId: "space",
        mode: "write",
        expectedRevision: 2,
      });
      await expect(f.propose()).rejects.toThrow("SONG_PAGES_DENIED");
    },
  );

  it("recovers the original pending identity after rebind without approving, waiting or creating it anew", async () => {
    const f = fixture();
    await f.link();
    await f.bind();
    const review = as(await f.propose(), "review").review;
    await f.bind(["space"], 1);
    expect(await f.propose()).toEqual({ type: "review", review });
    await expect(f.service.waitForReview(f.agent, review.id, review.digest)).rejects.toThrow(
      "SONG_PAGES_DENIED",
    );
    await expect(
      f.run({
        action: "decide_review",
        reviewId: review.id,
        expectedDigest: review.digest,
        decision: "approve",
      }),
    ).rejects.toThrow("SONG_PAGES_DENIED");
    expect(
      as(await f.run({ action: "list_reviews", spaceId: "space" }), "reviews").reviews,
    ).toHaveLength(1);
    expect(as(await f.run({ action: "list_pages", spaceId: "space" }), "pages").pages).toHaveLength(
      0,
    );
  });
});
