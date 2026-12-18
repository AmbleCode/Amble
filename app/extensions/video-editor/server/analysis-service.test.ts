import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import type { PluginHandlerContext } from "@amble/plugin/server";
import { AnalysisService } from "./analysis-service";
import { MediaStore } from "./media-store";
import { ProjectStore } from "./project-store";
import { VideoEditorService } from "./editor-service";

const roots: string[] = [];
const scope = { projectId: "project", workspaceId: "workspace" };
const panel = "renderer-panel-1";
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

function contextFor(id: string) {
  return {
    paseo: {
      workspaces: {
        ref: () => ({
          refresh: async () => ({ id, projectId: "project", archivingAt: null }),
        }),
      },
    },
  } as unknown as PluginHandlerContext;
}
const context = contextFor("workspace");

async function fixture(options: { captionBlocker?: string | null } = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-video-analysis-"));
  roots.push(root);
  let index = 0;
  const id = () => `id${++index}`;
  let time = Date.parse("2026-12-14T12:00:00.000Z");
  const now = () => new Date(time).toISOString();
  const media = new MediaStore({ root, id });
  const projects = new ProjectStore({ root, id, now, exists: async () => true });
  const editor = new VideoEditorService({ projectStore: projects, mediaStore: media, now, id });
  const analysis = new AnalysisService(
    editor,
    async () => options.captionBlocker ?? null,
    () => time,
    id,
  );
  const base = await editor.snapshot(scope, context);
  await projects.apply(scope, base.document.revision, "manual", (document) => ({
    document: {
      ...document,
      revision: document.revision + 1,
      assets: [
        {
          id: "asset1",
          kind: "video" as const,
          name: "talk.mp4",
          mime: "video/mp4",
          bytes: 10,
          duration: 10,
          width: 1920,
          height: 1080,
          missing: false,
          source: { kind: "store" as const, key: "assets/asset1/talk.mp4" },
        },
      ],
    },
    label: "Seed",
    changed: true,
  }));
  const added = await editor.apply(scope, context, 2, "manual", {
    type: "add_clip",
    assetId: "asset1",
    trackId: "V1",
    start: 0,
    duration: 10,
    inPoint: 0,
  });
  return {
    root,
    editor,
    analysis,
    revision: added.document.revision,
    clipId: added.document.clips[0]!.id,
    advance(milliseconds: number) {
      time += milliseconds;
    },
    snapshot: () => editor.snapshot(scope, context),
  };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

async function detected(f: Fixture, kind: "silence" | "captions" | "beats", result: object) {
  const { job } = await f.analysis.start(scope, context, {
    expectedRevision: f.revision,
    clipId: f.clipId,
    kind,
  });
  await f.analysis.claim(scope, context, panel);
  await f.analysis.complete(scope, context, { jobId: job.id, rendererId: panel, result });
  return job.id;
}

describe("detection jobs", () => {
  test("say plainly that no editor is open, then run when one asks for work", async () => {
    const f = await fixture();
    const { job } = await f.analysis.start(scope, context, {
      expectedRevision: f.revision,
      clipId: f.clipId,
      kind: "silence",
      thresholdDb: -30,
      sensitivity: 1,
    });
    expect(job.status).toBe("queued");
    expect(job.editorOpen).toBe(false);
    expect(job.message).toContain("Ask the person to open the Video editor");
    expect(job.settings).toEqual({ thresholdDb: -30 });

    const { work } = await f.analysis.claim(scope, context, panel);
    expect(work).toMatchObject({ jobId: job.id, kind: "silence", clip: { id: f.clipId } });
    expect(work?.asset.id).toBe("asset1");
    const running = await f.analysis.get(scope, context, job.id);
    expect(running.jobs[0]).toMatchObject({ status: "running", editorOpen: true });
    expect(
      await f.analysis.heartbeat(scope, context, {
        jobId: job.id,
        rendererId: panel,
        phase: "analysing",
        progress: 0.5,
      }),
    ).toEqual({ running: true });
    expect((await f.analysis.get(scope, context)).jobs[0]).toMatchObject({ progress: 0.5 });
  });

  test("apply silences once, on the current revision, as one shared undo step", async () => {
    const f = await fixture();
    const jobId = await detected(f, "silence", {
      silences: [
        { start: 1, end: 2 },
        { start: 4, end: 5 },
        { start: 7, end: 8 },
      ],
    });
    await expect(
      f.analysis.apply(scope, context, { jobId, expectedRevision: f.revision - 1 }),
    ).rejects.toThrow("VIDEO_EDITOR_REVISION_CONFLICT");
    const applied = await f.analysis.apply(scope, context, {
      jobId,
      expectedRevision: f.revision,
      exclude: [1],
    });
    expect(applied.applied).toBe(2);
    const after = await f.snapshot();
    expect(after.document.revision).toBe(f.revision + 1);
    expect(after.document.clips.reduce((sum, clip) => sum + clip.duration, 0)).toBeCloseTo(8);
    await expect(
      f.analysis.apply(scope, context, { jobId, expectedRevision: applied.revision }),
    ).rejects.toThrow("VIDEO_EDITOR_ANALYSIS_APPLIED");
    const undone = await f.editor.undo(scope, context, applied.revision);
    expect(undone.document.clips).toHaveLength(1);
    expect(undone.document.clips[0]!.duration).toBe(10);
  });

  test("add captions without duplicating them on a retry, and beats in one undo step", async () => {
    const f = await fixture();
    const captions = await detected(f, "captions", {
      cues: Array.from({ length: 250 }, (_, index) => ({
        start: index * 0.04,
        end: index * 0.04 + 0.03,
        text: `line ${index}`,
      })),
    });
    const first = await f.analysis.apply(scope, context, {
      jobId: captions,
      expectedRevision: f.revision,
    });
    expect(first.applied).toBe(250);
    const retry = await f.analysis.apply(scope, context, {
      jobId: captions,
      expectedRevision: first.revision,
    });
    expect(retry).toMatchObject({ applied: 0, revision: first.revision });
    f.revision = first.revision;
    const beats = await detected(f, "beats", {
      beats: Array.from({ length: 45 }, (_, index) => index * 0.2),
    });
    const marked = await f.analysis.apply(scope, context, {
      jobId: beats,
      expectedRevision: first.revision,
    });
    expect(marked.applied).toBe(45);
    expect((await f.snapshot()).document.markers).toHaveLength(45);
    const undone = await f.editor.undo(scope, context, marked.revision);
    expect(undone.document.markers ?? []).toHaveLength(0);
    expect(undone.document.subtitles).toHaveLength(250);
  });

  test("refuse a result for a clip that changed, before and after it ran", async () => {
    const f = await fixture();
    const done = await detected(f, "silence", { silences: [{ start: 1, end: 2 }] });
    const { job: waiting } = await f.analysis.start(scope, context, {
      expectedRevision: f.revision,
      clipId: f.clipId,
      kind: "beats",
    });
    const trimmed = await f.editor.apply(scope, context, f.revision, "manual", {
      type: "trim_clip",
      clipId: f.clipId,
      inPoint: 0,
      duration: 6,
    });
    await expect(
      f.analysis.apply(scope, context, {
        jobId: done,
        expectedRevision: trimmed.document.revision,
      }),
    ).rejects.toThrow("VIDEO_EDITOR_ANALYSIS_STALE");
    expect(await f.analysis.claim(scope, context, panel)).toEqual({ work: null });
    expect((await f.analysis.get(scope, context, waiting.id)).jobs[0]).toMatchObject({
      status: "failed",
      error: "VIDEO_EDITOR_ANALYSIS_STALE",
    });
  });

  test("stop on cancel, report a silent panel as interrupted and drop unclaimed jobs", async () => {
    const f = await fixture();
    const start = (kind: "silence" | "beats") =>
      f.analysis.start(scope, context, {
        expectedRevision: f.revision,
        clipId: f.clipId,
        kind,
      });
    const first = (await start("silence")).job;
    expect((await start("silence")).job.id).toBe(first.id);
    await f.analysis.claim(scope, context, panel);
    await f.analysis.cancel(scope, context, first.id);
    expect(
      await f.analysis.complete(scope, context, {
        jobId: first.id,
        rendererId: panel,
        result: { silences: [] },
      }),
    ).toEqual({ accepted: false });

    const second = (await start("silence")).job;
    await f.analysis.claim(scope, context, panel);
    f.advance(121_000);
    expect((await f.analysis.get(scope, context, second.id)).jobs[0]!.error).toBe(
      "VIDEO_EDITOR_ANALYSIS_INTERRUPTED",
    );

    const third = (await start("beats")).job;
    f.advance(31 * 60_000);
    expect((await f.analysis.get(scope, context, third.id)).jobs[0]!.error).toBe(
      "VIDEO_EDITOR_ANALYSIS_EXPIRED",
    );
  });

  test("refuse captions without the model, other workspaces and non-audio settings", async () => {
    const f = await fixture({ captionBlocker: "VIDEO_EDITOR_CAPTION_MODEL_MISSING" });
    await expect(
      f.analysis.start(scope, context, {
        expectedRevision: f.revision,
        clipId: f.clipId,
        kind: "captions",
      }),
    ).rejects.toThrow("VIDEO_EDITOR_CAPTION_MODEL_MISSING");
    const { job } = await f.analysis.start(scope, context, {
      expectedRevision: f.revision,
      clipId: f.clipId,
      kind: "silence",
    });
    const foreign = { projectId: "project", workspaceId: "other" };
    await expect(f.analysis.get(foreign, contextFor("other"), job.id)).rejects.toThrow(
      "VIDEO_EDITOR_ANALYSIS_NOT_FOUND",
    );
    await expect(f.analysis.get(scope, contextFor("other"), job.id)).rejects.toThrow(
      "VIDEO_EDITOR_SCOPE_DENIED",
    );
  });

  test("leave nothing about jobs in the stored project, so older builds still read it", async () => {
    const f = await fixture();
    await detected(f, "silence", { silences: [{ start: 1, end: 2 }] });
    const directory = path.join(f.root, "projects");
    for (const name of await readdir(directory)) {
      expect(await readFile(path.join(directory, name), "utf8")).not.toContain("analysis");
    }
  });
});
