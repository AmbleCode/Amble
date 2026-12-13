import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { designNotesMessage, unsentNotes } from "../shared/review";
import { createDesignService, type DesignService } from "./design-service";
import { createReviewStore, type ReviewStore } from "./review-store";

const scope = { projectId: "p1", workspaceId: "w1" };
const context = {
  paseo: {
    workspaces: {
      ref: () => ({ refresh: async () => ({ id: "w1", projectId: "p1", archivingAt: null }) }),
    },
  },
} as never;

let directory: string;
let service: DesignService;
let reviews: ReviewStore;

beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), "amble-design-review-"));
  service = createDesignService({ dataDirectory: directory });
  reviews = createReviewStore({ dataDirectory: directory, service });
});
afterEach(() => rm(directory, { recursive: true, force: true }));

async function create(html: string) {
  const state = await service.create(scope, context, {
    title: "Pitch",
    kind: "page",
    html,
    expectedRevision: (await service.snapshot(scope, context)).revision,
  });
  return state.document!.artifact.id;
}

async function update(artifactId: string, html: string) {
  const { revision } = await service.snapshot(scope, context);
  await service.update(scope, context, { artifactId, html, expectedRevision: revision });
}

const get = (artifactId: string) =>
  reviews.get(scope, context, { artifactId, includeApprovedHtml: true });

describe("design review", () => {
  test("a newer version waits for review and never replaces the approved one", async () => {
    const id = await create("<p>one</p>");
    const first = await get(id);
    expect(first.state).toBe("waiting");
    await reviews.decide(scope, context, {
      artifactId: id,
      hash: first.hash,
      decision: "approved",
    });

    await update(id, "<p>two</p>");
    const second = await get(id);
    expect(second.state).toBe("waiting");
    expect(second.approved?.hash).toBe(first.hash);
    expect(second.approvedHtml).toBe("<p>one</p>");
  });

  test("keeps the approved content when undo gives its revision number to new content", async () => {
    const id = await create("<p>one</p>");
    await update(id, "<p>two</p>");
    const approved = await get(id);
    await reviews.decide(scope, context, {
      artifactId: id,
      hash: approved.hash,
      decision: "approved",
    });
    const { revision } = await service.snapshot(scope, context);
    await service.undo(scope, context, { artifactId: id, expectedRevision: revision });
    await update(id, "<p>three</p>");

    const after = await get(id);
    expect(after.revision).toBe(approved.revision);
    expect(after.state).toBe("waiting");
    expect(after.approvedHtml).toBe("<p>two</p>");
  });

  test("refuses a decision on a version that changed, and records a rejection", async () => {
    const id = await create("<p>one</p>");
    const seen = await get(id);
    await update(id, "<p>two</p>");
    await expect(
      reviews.decide(scope, context, { artifactId: id, hash: seen.hash, decision: "approved" }),
    ).rejects.toThrow("LYRE_DESIGN_REVISION_CONFLICT");

    const current = await get(id);
    const rejected = await reviews.decide(scope, context, {
      artifactId: id,
      hash: current.hash,
      decision: "rejected",
      note: " too dark ",
    });
    expect(rejected.state).toBe("rejected");
    expect(rejected.approved).toBeNull();
    expect(rejected.verdicts).toMatchObject([{ state: "rejected", note: "too dark" }]);
  });

  test("a note is unsent until sent, and unsent again once reworded", async () => {
    const id = await create("<p>one</p>");
    const note = {
      id: "c1",
      updatedAt: 1,
      status: "open" as const,
      author: "person" as const,
    };
    const review = await reviews.markSent(scope, context, {
      artifactId: id,
      notes: [{ commentId: "c1", updatedAt: 1 }],
    });
    expect(unsentNotes([note], review.sent)).toEqual([]);
    expect(unsentNotes([{ ...note, updatedAt: 2 }], review.sent)).toHaveLength(1);
    expect(unsentNotes([{ ...note, id: "c2", author: "agent" as never }], [])).toEqual([]);
  });

  test("sends every note in one message that names the approved revision", () => {
    const message = designNotesMessage({
      artifactId: "pitch",
      title: "Pitch",
      revision: 3,
      approvedRevision: 2,
      notes: [
        { id: "c1", number: 1, text: "Bigger\nheading", target: null },
        {
          id: "c2",
          number: 2,
          text: "Softer",
          target: { tag: "h1", selector: "h1", snippet: "Hi" },
        },
      ],
    });
    expect(message).toContain('2 notes on "Pitch"');
    expect(message).toContain("Revision 2 is approved and is kept as it is");
    expect(message).toContain("1. (comment c1) Bigger heading");
    expect(message).toContain('2. (comment c2) [<h1> h1 "Hi"] Softer');
  });
});
