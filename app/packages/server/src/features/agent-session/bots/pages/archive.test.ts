import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { SongPageReview, SongPageSource } from "@getpaseo/protocol/song-pages";
import { FileBotsPagesPersistence, BotsPagesService, type BotsPagesAccess } from "./index.js";
import { BotsArchiveFiles } from "./archive-files.js";
import type { BotsPagesState } from "./contracts.js";

const directories: string[] = [];
afterEach(async () => {
  for (const directory of directories.splice(0))
    await rm(directory, { recursive: true, force: true });
});
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const keyHash = (value: string) => createHash("sha256").update(value).digest("hex");
const source: SongPageSource = {
  agentId: "agent",
  kind: "agent",
  dotId: "dot",
  bindingRevision: 1,
};
function closedReview(
  index: number,
  decision: "pending" | "declined" | "approved" = "declined",
): SongPageReview {
  const draft = {
    spaceId: "space",
    title: `Review ${index}`,
    content: `Original ${index}`,
    parentId: null,
  };
  return {
    id: `review-${index}`,
    requestId: `proposal-${index}`,
    draft,
    source,
    digest: hash({ draft, source }),
    createdAt: 100,
    decision,
    pageId: decision === "approved" ? "approved-page" : null,
    savedRevision: decision === "approved" ? 1 : null,
    deleted: false,
  };
}
async function fixture(overrides: Partial<BotsPagesState> = {}) {
  const directory = await mkdtemp(path.join(tmpdir(), "amble-song-archive-"));
  directories.push(directory);
  const persistence = new FileBotsPagesPersistence(directory);
  const state: BotsPagesState = {
    version: 1,
    spaces: [{ id: "space", name: "S", description: "" }],
    pages: [],
    reviews: [],
    receipts: [],
    bindings: [
      {
        agentId: "agent",
        dotId: "dot",
        spaceIds: ["space"],
        defaultSpaceId: "space",
        mode: "write",
        revision: 1,
      },
    ],
    ...overrides,
  };
  await persistence.save("owner", state);
  const owner: BotsPagesAccess = {
    ownerId: "owner",
    actor: "owner",
    authorize: async () => true,
    authorizeAgent: async () => true,
  };
  const agent: BotsPagesAccess = {
    ownerId: "owner",
    actor: "agent",
    agentId: "agent",
    authorize: async () => true,
  };
  let counter = 0;
  const service = new BotsPagesService({
    persistence,
    newId: () => `fresh-${++counter}`,
    now: () => 200,
  });
  const propose = () =>
    service.execute(owner, {
      action: "propose_page",
      requestId: "new-proposal",
      spaceId: "space",
      title: "New",
      content: "New draft",
      parentId: null,
    });
  return { directory, persistence, state, owner, agent, service, propose };
}

describe("no-wire immutable Music archive", () => {
  it("offloads a closed review before capacity commit and keeps exact get/retry/source/digest reachable", async () => {
    const reviews = Array.from({ length: 128 }, (_, index) => closedReview(index));
    const f = await fixture({ reviews });
    await f.propose();
    expect(((await f.persistence.load("owner")) as BotsPagesState).reviews).toHaveLength(128);
    expect(
      await f.service.execute(f.agent, { action: "get_review", reviewId: reviews[0]!.id }),
    ).toEqual({ type: "review", review: reviews[0] });
    expect(
      await f.service.execute(f.agent, {
        action: "propose_page",
        requestId: reviews[0]!.requestId,
        ...reviews[0]!.draft,
      }),
    ).toEqual({ type: "review", review: reviews[0] });
    await expect(
      f.service.execute(f.agent, {
        action: "propose_page",
        requestId: reviews[0]!.requestId,
        ...reviews[0]!.draft,
        content: "Changed",
      }),
    ).rejects.toThrow("SONG_PAGES_REVIEW_CHANGED");
    await expect(
      f.service.execute(
        { ...f.agent, agentId: "foreign" },
        { action: "get_review", reviewId: reviews[0]!.id },
      ),
    ).rejects.toThrow("SONG_PAGES_NOT_FOUND");
    const restart = new BotsPagesService({
      persistence: new FileBotsPagesPersistence(f.directory),
    });
    expect(
      await restart.execute(f.owner, { action: "get_review", reviewId: reviews[0]!.id }),
    ).toEqual({ type: "review", review: reviews[0] });
  });

  it("keeps active originals if archival succeeds but active replacement fails; retry is exact and idempotent", async () => {
    const reviews = Array.from({ length: 128 }, (_, index) => closedReview(index));
    const f = await fixture({ reviews });
    const save = f.persistence.save.bind(f.persistence);
    f.persistence.save = async () => {
      throw new Error("Active write failed");
    };
    await expect(f.propose()).rejects.toThrow("SONG_PAGES_UNAVAILABLE");
    expect(((await f.persistence.load("owner")) as BotsPagesState).reviews).toEqual(reviews);
    expect(await f.persistence.archive.reviewRequest("owner", reviews[0]!.requestId)).toEqual(
      reviews[0],
    );
    f.persistence.save = save;
    const result = await f.propose();
    expect(await f.propose()).toEqual(result);
    expect(((await f.persistence.load("owner")) as BotsPagesState).reviews).toHaveLength(128);
  });

  it("recovers a crash between immutable review body and request-index publication without losing active proof", async () => {
    const reviews = Array.from({ length: 128 }, (_, index) => closedReview(index));
    const f = await fixture({ reviews });
    const put = f.persistence.archive.putReview.bind(f.persistence.archive);
    f.persistence.archive.putReview = async (owner, review) => {
      const key = keyHash(review.id);
      await new BotsArchiveFiles(f.directory).write(
        [`${keyHash(owner)}.archive`, "reviews", key.slice(0, 2), `${key}.json`],
        review,
      );
      throw new Error("Crash before request index");
    };
    await expect(f.propose()).rejects.toThrow("SONG_PAGES_UNAVAILABLE");
    expect(await f.persistence.archive.review("owner", reviews[0]!.id)).toEqual(reviews[0]);
    expect(await f.persistence.archive.reviewRequest("owner", reviews[0]!.requestId)).toBeNull();
    expect(((await f.persistence.load("owner")) as BotsPagesState).reviews).toEqual(reviews);
    f.persistence.archive.putReview = put;
    await f.propose();
    expect(await f.persistence.archive.reviewRequest("owner", reviews[0]!.requestId)).toEqual(
      reviews[0],
    );
  });

  it("recovers an uncertain active commit from the original request without another save or lost archive", async () => {
    const f = await fixture({
      reviews: Array.from({ length: 128 }, (_, index) => closedReview(index)),
    });
    const save = f.persistence.save.bind(f.persistence);
    f.persistence.save = async (owner, state) => {
      await save(owner, state);
      throw new Error("Commit response lost");
    };
    await expect(f.propose()).rejects.toThrow("SONG_PAGES_UNAVAILABLE");
    f.persistence.save = async () => {
      throw new Error("Retry must only read");
    };
    expect(await f.propose()).toMatchObject({
      type: "review",
      review: { requestId: "new-proposal", decision: "pending" },
    });
    expect(await f.persistence.archive.review("owner", "review-0")).toMatchObject({
      digest: closedReview(0).digest,
    });
  });

  it("offloads receipts at the cap, preserves used supplied IDs and source proof, and recovers deleted outcomes", async () => {
    const create = {
      action: "create_page",
      requestId: "original-create",
      pageId: "original-page",
      spaceId: "space",
      parentId: null,
      title: "Original",
      content: "Original content",
    };
    const f = await fixture({
      pages: [
        {
          id: "original-page",
          spaceId: "space",
          parentId: null,
          title: "Original",
          content: "Original content",
          revision: 1,
          updatedAt: 100,
          source,
        },
      ],
      receipts: Array.from({ length: 512 }, (_, index) =>
        index === 0
          ? {
              requestId: create.requestId,
              digest: hash(create),
              kind: "created",
              pageId: create.pageId,
              spaceId: "space",
              revision: 1,
              deleted: false,
            }
          : {
              requestId: `delete-${index}`,
              digest: "a".repeat(64),
              kind: "deleted",
              pageId: `retired-${index}`,
              spaceId: "space",
              revision: 1,
              deleted: true,
            },
      ),
    });
    await f.service.execute(f.owner, {
      ...create,
      requestId: "fresh-create",
      pageId: "fresh-page",
    });
    expect(await f.service.execute(f.owner, create)).toMatchObject({
      type: "receipt",
      receipt: { pageId: "original-page", deleted: false },
    });
    await f.service.execute(f.owner, {
      action: "delete_page",
      requestId: "remove-original",
      spaceId: "space",
      pageId: "original-page",
      expectedRevision: 1,
    });
    expect(await f.service.execute(f.owner, create)).toMatchObject({
      type: "receipt",
      receipt: { pageId: "original-page", deleted: true, digest: hash(create) },
    });
    await expect(f.service.execute(f.owner, { ...create, requestId: "resurrect" })).rejects.toThrow(
      "SONG_PAGES_CONFLICT",
    );
    const key = keyHash("original-page");
    const proof = JSON.parse(
      await readFile(
        path.join(
          f.directory,
          `${keyHash("owner")}.archive`,
          "page-sources",
          key.slice(0, 2),
          `${key}.json`,
        ),
        "utf8",
      ),
    );
    expect(proof).toEqual({ pageId: "original-page", source });
    expect(await f.persistence.archive.pageUsed("owner", "original-page")).toBe(true);
  });

  it("derives saved-then-deleted archived review status without mutating the immutable original", async () => {
    const original = closedReview(0, "approved");
    const f = await fixture({
      reviews: [original, ...Array.from({ length: 127 }, (_, index) => closedReview(index + 1))],
      pages: [{ ...original.draft, id: "approved-page", revision: 1, updatedAt: 100, source }],
    });
    await f.propose();
    await f.service.execute(f.owner, {
      action: "delete_page",
      requestId: "delete-approved",
      spaceId: "space",
      pageId: "approved-page",
      expectedRevision: 1,
    });
    expect(
      await f.service.execute(f.owner, { action: "get_review", reviewId: original.id }),
    ).toMatchObject({ type: "review", review: { deleted: true, digest: original.digest, source } });
    expect(await f.persistence.archive.review("owner", original.id)).toEqual(original);
    expect(
      await f.service.execute(f.owner, {
        action: "decide_review",
        reviewId: original.id,
        expectedDigest: original.digest,
        decision: "approve",
      }),
    ).toMatchObject({ type: "review", review: { deleted: true } });
    expect(((await f.persistence.load("owner")) as BotsPagesState).pages).toHaveLength(0);
  });

  it("never archives pending reviews or raises their real concurrent capacity", async () => {
    const reviews = Array.from({ length: 128 }, (_, index) => closedReview(index, "pending"));
    const f = await fixture({ reviews });
    await expect(f.propose()).rejects.toThrow("SONG_PAGES_LIMIT");
    expect(((await f.persistence.load("owner")) as BotsPagesState).reviews).toEqual(reviews);
    expect(await f.persistence.archive.reviewRequest("owner", reviews[0]!.requestId)).toBeNull();
  });

  it("archives empty bindings with a monotonic revision fence so regrant cannot revive an old proposal", async () => {
    const pending = closedReview(0, "pending");
    const f = await fixture({
      reviews: [pending],
      bindings: Array.from({ length: 512 }, (_, index) => ({
        agentId: index === 0 ? "agent" : `old-agent-${index}`,
        dotId: "dot",
        spaceIds: [],
        defaultSpaceId: null,
        mode: "write",
        revision: 2,
      })),
    });
    await f.service.execute(f.owner, {
      action: "bind_agent",
      agentId: "new-agent",
      dotId: "dot",
      spaceIds: ["space"],
      defaultSpaceId: "space",
      mode: "write",
      expectedRevision: 0,
    });
    expect(await f.persistence.archive.bindingRevision("owner", "agent")).toBe(2);
    const rebound = await f.service.execute(f.owner, {
      action: "bind_agent",
      agentId: "agent",
      dotId: "dot",
      spaceIds: ["space"],
      defaultSpaceId: "space",
      mode: "write",
      expectedRevision: 0,
    });
    expect(rebound).toMatchObject({ type: "binding", binding: { revision: 3 } });
    await expect(
      f.service.execute(f.owner, {
        action: "decide_review",
        reviewId: pending.id,
        expectedDigest: pending.digest,
        decision: "approve",
      }),
    ).rejects.toThrow("SONG_PAGES_DENIED");
    expect(((await f.persistence.load("owner")) as BotsPagesState).pages).toHaveLength(0);
  });

  it("refuses changed immutable data and corrupt indexed records without overwriting or inventing outcomes", async () => {
    const f = await fixture();
    const review = closedReview(0);
    await f.persistence.archive.putReview("owner", review);
    const draft = { ...review.draft, content: "Changed" };
    await expect(
      f.persistence.archive.putReview("owner", {
        ...review,
        draft,
        digest: hash({ draft, source }),
      }),
    ).rejects.toThrow("SONG_PAGES_CONFLICT");
    expect(await f.persistence.archive.reviewRequest("owner", review.requestId)).toEqual(review);
    const key = keyHash(review.id);
    const target = path.join(
      f.directory,
      `${keyHash("owner")}.archive`,
      "reviews",
      key.slice(0, 2),
      `${key}.json`,
    );
    await writeFile(target, "{corrupt", "utf8");
    await expect(
      f.service.execute(f.owner, { action: "get_review", reviewId: review.id }),
    ).rejects.toThrow("SONG_PAGES_UNAVAILABLE");
    expect(await readFile(target, "utf8")).toBe("{corrupt");
  });

  it("treats a missing active file with existing archive as unavailable, never synthetic page deletion or a fresh store", async () => {
    const f = await fixture();
    await f.persistence.archive.putReview("owner", closedReview(0));
    await rm(path.join(f.directory, `${keyHash("owner")}.json`));
    await expect(
      f.service.execute(f.owner, {
        action: "link_space",
        spaceId: "space",
        name: "S",
        description: "",
      }),
    ).rejects.toThrow("SONG_PAGES_UNAVAILABLE");
    await expect(
      f.service.execute(f.owner, { action: "get_review", reviewId: "review-0" }),
    ).rejects.toThrow("SONG_PAGES_UNAVAILABLE");
  });

  it.each(["approved", "declined"] as const)(
    "recovers archived %s using its original source after rebind while denying changed/foreign retries",
    async (decision) => {
      const original = closedReview(0, decision);
      const f = await fixture({
        reviews: [original, ...Array.from({ length: 127 }, (_, index) => closedReview(index + 1))],
        pages:
          decision === "approved"
            ? [{ ...original.draft, id: "approved-page", revision: 1, updatedAt: 100, source }]
            : [],
      });
      await f.propose();
      await f.service.execute(f.owner, {
        action: "bind_agent",
        agentId: "agent",
        dotId: "dot",
        spaceIds: ["space"],
        defaultSpaceId: "space",
        mode: "write",
        expectedRevision: 1,
      });
      const restart = new BotsPagesService({
        persistence: new FileBotsPagesPersistence(f.directory),
      });
      const request = { action: "propose_page", requestId: original.requestId, ...original.draft };
      expect(await restart.execute(f.agent, request)).toEqual({ type: "review", review: original });
      expect(await restart.waitForReview(f.agent, original.id, original.digest)).toEqual(original);
      await expect(
        restart.execute(f.agent, { ...request, content: "Changed original" }),
      ).rejects.toThrow("SONG_PAGES_REVIEW_CHANGED");
      await restart.execute(f.owner, {
        action: "bind_agent",
        agentId: "foreign",
        dotId: "dot",
        spaceIds: ["space"],
        defaultSpaceId: "space",
        mode: "write",
        expectedRevision: 0,
      });
      await expect(restart.execute({ ...f.agent, agentId: "foreign" }, request)).rejects.toThrow(
        "SONG_PAGES_DENIED",
      );
      expect(await f.persistence.archive.reviewRequest("owner", original.requestId)).toEqual(
        original,
      );
    },
  );
});
