import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { VIDEO_EDITOR_MAX_JOBS } from "../shared/limits";
import {
  addNote,
  decide,
  draftNotes,
  editNote,
  emptyReview,
  markSent,
  timecode,
  videoNotesMessage,
} from "../shared/review";
import { createVideoEditorService, type VideoEditorService } from "./editor-service";

const scope = { projectId: "p1", workspaceId: "w1" };
const context = {
  paseo: {
    workspaces: {
      ref: () => ({ refresh: async () => ({ id: "w1", projectId: "p1", archivingAt: null }) }),
    },
  },
} as never;

const note = { jobId: "a", text: "Louder", start: 1, end: null, duration: 10, now: 1 };

describe("review rules", () => {
  test("one version is approved at a time and only a decision changes it", () => {
    let review = decide(emptyReview(), { ...note, decision: "approved", note: "" });
    review = decide(review, { ...note, jobId: "b", decision: "rejected", note: "" });
    expect(review.approved?.jobId).toBe("a");
    expect(review.notes).toMatchObject([{ jobId: "b", text: "Rejected: not this one." }]);
    review = decide(review, { ...note, jobId: "b", decision: "approved", note: "" });
    expect(review.approved?.jobId).toBe("b");
    expect(review.verdicts).toEqual([]);
  });

  test("request changes needs words and keeps them as a note", () => {
    expect(() => decide(emptyReview(), { ...note, decision: "changes", note: "  " })).toThrow(
      "VIDEO_EDITOR_NOTE_EMPTY",
    );
  });

  test("refuses a backwards range or a moment past the end", () => {
    expect(() => addNote(emptyReview(), { ...note, start: 3, end: 2 })).toThrow(
      "VIDEO_EDITOR_NOTE_RANGE",
    );
    expect(() => addNote(emptyReview(), { ...note, start: 11 })).toThrow("VIDEO_EDITOR_NOTE_RANGE");
  });

  test("a note reworded while sending stays queued", () => {
    let review = addNote(emptyReview(), note);
    review = editNote(review, { noteId: "n1", text: "Much louder", now: 2 });
    expect(draftNotes(markSent(review, [{ noteId: "n1", updatedAt: 1 }]))).toHaveLength(1);
    expect(draftNotes(markSent(review, [{ noteId: "n1", updatedAt: 2 }]))).toHaveLength(0);
  });

  test("sends moments and ranges together and names the approved export", () => {
    let review = addNote(emptyReview(), note);
    review = addNote(review, { ...note, text: "Cut\nthis", start: 2, end: 4 });
    const message = videoNotesMessage({
      title: "Launch",
      videoProjectId: "main",
      approved: { jobId: "a", revision: 3 },
      notes: review.notes,
      revisionOf: () => 3,
    });
    expect(message).toContain('2 notes on "Launch"');
    expect(message).toContain("revision 3 (a) is approved and is kept");
    expect(message).toContain("1. (note n1, export a of revision 3, 0:01.0) Louder");
    expect(message).toContain("2. (note n2, export a of revision 3, 0:02.0 to 0:04.0) Cut this");
    expect(timecode(59.96)).toBe("1:00.0");
  });
});

describe("approved export", () => {
  let directory: string;
  let service: VideoEditorService;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), "amble-video-review-"));
    service = createVideoEditorService({ dataDirectory: directory });
    const { document } = await service.snapshot(scope, context);
    await service.apply(scope, context, document.revision, "manual", {
      type: "add_title",
      text: "Hi",
      start: 0,
      duration: 2,
    });
  });
  afterEach(() => rm(directory, { recursive: true, force: true }));

  async function exportOnce(): Promise<string> {
    const { document } = await service.snapshot(scope, context);
    const { job } = await service.startExport(scope, context, {
      expectedRevision: document.revision,
      format: "webm",
    });
    await service.claimExport(scope, context, job.id, "renderer-1");
    const data = Buffer.from("video").toString("base64");
    const { uploadId } = await service.beginExportUpload(scope, context, {
      jobId: job.id,
      rendererId: "renderer-1",
      name: "a.webm",
      mime: "video/webm",
      bytes: 5,
      duration: 2,
    });
    await service.appendExportChunk(scope, context, uploadId, data);
    await service.finishExportUpload(scope, context, uploadId, "renderer-1");
    return job.id;
  }

  test("is never pruned however many newer versions are exported", async () => {
    const approved = await exportOnce();
    await service.decideVideoVersion(scope, context, {
      jobId: approved,
      decision: "approved",
      note: "",
      start: null,
      end: null,
    });
    for (let index = 0; index < VIDEO_EDITOR_MAX_JOBS + 2; index += 1) await exportOnce();
    // The snapshot lists only the newest jobs, so the review carries the approved one itself.
    const { jobs } = await service.snapshot(scope, context);
    expect(jobs.map((job) => job.id)).not.toContain(approved);
    const { review, approvedExport } = await service.getReview(scope, context);
    expect(review.approved?.jobId).toBe(approved);
    expect(approvedExport).toMatchObject({ id: approved, status: "completed" });
    expect((await service.getExport(scope, context, approved)).job.output?.bytes).toBe(5);
  });

  test("only a finished export can be reviewed", async () => {
    await expect(
      service.addVideoNote(scope, context, {
        jobId: "export_missing",
        text: "x",
        start: null,
        end: null,
      }),
    ).rejects.toThrow("VIDEO_EDITOR_EXPORT_NOT_FOUND");
  });
});
