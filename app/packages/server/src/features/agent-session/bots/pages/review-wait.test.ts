import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SONG_REVIEW_WAIT_TIMEOUT_MS,
  BotsPagesService,
  type BotsPagesAccess,
  type BotsPagesPorts,
} from "./index.js";

const services: BotsPagesService[] = [];
const captureWaitError = (error: unknown) => error;
afterEach(() => {
  for (const service of services.splice(0)) service.dispose();
  vi.useRealTimers();
});
async function fixture(extra: Partial<BotsPagesPorts> = {}) {
  const records = new Map<string, unknown>();
  const persistence = {
    load: async (key: string) => structuredClone(records.get(key) ?? null),
    save: async (key: string, value: unknown) => {
      records.set(key, structuredClone(value));
    },
  };
  const release = vi.fn();
  const waiting = vi.fn(() => release);
  const service = new BotsPagesService({ persistence, onReviewWaiting: waiting, ...extra });
  services.push(service);
  const owner: BotsPagesAccess = {
    ownerId: "owner",
    actor: "owner",
    authorize: async () => true,
    authorizeAgent: async (id) => id === "agent",
  };
  const agent: BotsPagesAccess = {
    ownerId: "owner",
    actor: "agent",
    agentId: "agent",
    authorize: async () => true,
  };
  await service.execute(owner, {
    action: "link_space",
    spaceId: "space",
    name: "S",
    description: "",
  });
  await service.execute(owner, {
    action: "bind_agent",
    agentId: "agent",
    dotId: "dot",
    spaceIds: ["space"],
    defaultSpaceId: "space",
    mode: "write",
    expectedRevision: 0,
  });
  const result = await service.execute(agent, {
    action: "propose_page",
    requestId: "r",
    spaceId: "space",
    title: "T",
    content: "Reviewed",
    parentId: null,
  });
  if (result.type !== "review") throw new Error("Missing review");
  const review = result.review;
  const decide = (decision: "approve" | "decline") =>
    service.execute(owner, {
      action: "decide_review",
      reviewId: review.id,
      expectedDigest: review.digest,
      decision,
    });
  const barrier = () => service.execute(owner, { action: "list_spaces" });
  return { service, owner, agent, review, decide, barrier, persistence, records, waiting, release };
}

describe("actual bounded Music review wait", () => {
  it.each(["approve", "decline"] as const)(
    "keeps the tool promise unsettled until exact owner %s, without holding the metadata lane",
    async (decision) => {
      const f = await fixture();
      vi.useFakeTimers();
      let settled = false;
      const pending = f.service
        .waitForReview(f.agent, f.review.id, f.review.digest)
        .then((review) => {
          settled = true;
          return review;
        });
      await f.barrier();
      expect(settled).toBe(false);
      expect(f.waiting).toHaveBeenCalledOnce();
      await expect(
        f.service.execute(f.owner, {
          action: "decide_review",
          reviewId: f.review.id,
          expectedDigest: "0".repeat(64),
          decision,
        }),
      ).rejects.toThrow("SONG_PAGES_REVIEW_CHANGED");
      expect(settled).toBe(false);
      await f.decide(decision);
      expect((await pending).decision).toBe(decision === "approve" ? "approved" : "declined");
      expect(f.release).toHaveBeenCalledOnce();
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it("recovers a decision committed before registration, including saved-then-deleted", async () => {
    const f = await fixture();
    const result = await f.decide("approve");
    if (result.type !== "review") throw new Error("Missing review");
    await f.service.execute(f.owner, {
      action: "delete_page",
      requestId: "delete",
      spaceId: "space",
      pageId: result.review.pageId,
      expectedRevision: 1,
    });
    expect(await f.service.waitForReview(f.agent, f.review.id, f.review.digest)).toMatchObject({
      decision: "approved",
      deleted: true,
    });
    expect(f.waiting).not.toHaveBeenCalled();
  });

  it("retains pending identity at the 30-second deadline and releases timer/listener ownership", async () => {
    const f = await fixture();
    vi.useFakeTimers();
    const controller = new AbortController();
    const removed = vi.spyOn(controller.signal, "removeEventListener");
    const pending = f.service
      .waitForReview(f.agent, f.review.id, f.review.digest, controller.signal)
      .catch((error: unknown) => error);
    await f.barrier();
    await vi.advanceTimersByTimeAsync(SONG_REVIEW_WAIT_TIMEOUT_MS);
    expect(await pending).toMatchObject({
      code: "SONG_PAGES_REVIEW_TIMEOUT",
      reviewId: f.review.id,
      digest: f.review.digest,
    });
    expect(
      await f.service.execute(f.agent, { action: "get_review", reviewId: f.review.id }),
    ).toMatchObject({ type: "review", review: { decision: "pending" } });
    expect(f.release).toHaveBeenCalledOnce();
    expect(removed).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("final reread recovers an actually committed decision after an unknown write instead of timing out or replaying", async () => {
    const f = await fixture();
    vi.useFakeTimers();
    const pending = f.service.waitForReview(f.agent, f.review.id, f.review.digest);
    await f.barrier();
    const save = f.persistence.save;
    f.persistence.save = async (key, value) => {
      await save(key, value);
      throw new Error("Unknown outcome");
    };
    await expect(f.decide("approve")).rejects.toThrow("SONG_PAGES_UNAVAILABLE");
    f.persistence.save = save;
    await vi.advanceTimersByTimeAsync(SONG_REVIEW_WAIT_TIMEOUT_MS);
    expect((await pending).decision).toBe("approved");
    const pages = await f.service.execute(f.owner, { action: "list_pages", spaceId: "space" });
    expect(pages.type === "pages" && pages.pages).toHaveLength(1);
  });

  it("cancels on tool signal, current-authority invalidation, binding revocation and service disposal", async () => {
    for (const reason of ["signal", "authority", "binding", "dispose"] as const) {
      const f = await fixture();
      vi.useFakeTimers();
      const controller = new AbortController();
      const pending = f.service
        .waitForReview(f.agent, f.review.id, f.review.digest, controller.signal)
        .catch((error: unknown) => error);
      await f.barrier();
      if (reason === "signal") controller.abort();
      if (reason === "authority") {
        f.agent.authorize = async () => false;
        f.service.authorizationChanged();
      }
      if (reason === "binding")
        await f.service.execute(f.owner, {
          action: "bind_agent",
          agentId: "agent",
          dotId: "dot",
          spaceIds: [],
          defaultSpaceId: null,
          mode: "write",
          expectedRevision: 1,
        });
      if (reason === "dispose") f.service.dispose();
      expect(await pending).toMatchObject({
        code:
          reason === "signal" || reason === "dispose"
            ? "SONG_PAGES_CANCELLED"
            : "SONG_PAGES_DENIED",
      });
      expect(f.release).toHaveBeenCalledOnce();
      expect(vi.getTimerCount()).toBe(0);
      vi.useRealTimers();
    }
  });

  it("rejects a changed digest and bounds duplicate waiters without leaking timers", async () => {
    const f = await fixture();
    vi.useFakeTimers();
    await expect(f.service.waitForReview(f.agent, f.review.id, "0".repeat(64))).rejects.toThrow(
      "SONG_PAGES_REVIEW_CHANGED",
    );
    const pending = Array.from({ length: 16 }, () =>
      f.service.waitForReview(f.agent, f.review.id, f.review.digest).catch(captureWaitError),
    );
    await expect(f.service.waitForReview(f.agent, f.review.id, f.review.digest)).rejects.toThrow(
      "SONG_PAGES_LIMIT",
    );
    f.service.dispose();
    const results = await Promise.all(pending);
    expect(results).toHaveLength(16);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("calls binding invalidation outside the serial lane so cancellation can reenter Pages", async () => {
    let service: BotsPagesService | undefined;
    let owner: BotsPagesAccess | undefined;
    const changes = vi.fn(async () => {
      if (service && owner) await service.execute(owner, { action: "list_spaces" });
    });
    const f = await fixture({ onBindingChanged: changes });
    service = f.service;
    owner = f.owner;
    await f.service.execute(f.owner, {
      action: "bind_agent",
      agentId: "agent",
      dotId: "dot",
      spaceIds: [],
      defaultSpaceId: null,
      mode: "write",
      expectedRevision: 1,
    });
    expect(changes).toHaveBeenCalledTimes(2);
    await f.service.execute(f.owner, {
      action: "bind_agent",
      agentId: "agent",
      dotId: "dot",
      spaceIds: ["space"],
      defaultSpaceId: "space",
      mode: "write",
      expectedRevision: 2,
    });
    await expect(f.service.waitForReview(f.agent, f.review.id, f.review.digest)).rejects.toThrow(
      "SONG_PAGES_DENIED",
    );
  });
});
