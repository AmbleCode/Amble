import { randomUUID } from "node:crypto";
import type { PluginHandlerContext } from "@amble/plugin/server";
import type { AnalysisJob, AnalysisResult, AnalysisSettings } from "../shared/actions/analysis";
import {
  ANALYSIS_PANEL_PRESENT_MS,
  ANALYSIS_QUEUE_MS,
  ANALYSIS_STALE_MS,
  MAX_ACTIVE_ANALYSES,
  MAX_KEPT_ANALYSES,
  analysisClipKey,
  audioBlocker,
  type AnalysisKind,
} from "../shared/analysis";
import { beatOperations, captionOperation, silenceOperation } from "../shared/analysis-operations";
import { CAPTION_MAX_CLIP_SECONDS } from "../shared/captions";
import type { EditorDocument, EditorOperation, MediaClip } from "../shared/editor";
import { roundTime } from "../shared/features/common";
import { MAX_MARKERS } from "../shared/features/markers";
import { sourceSpan } from "../shared/features/speed";
import { MAX_SUBTITLE_CUES } from "../shared/features/subtitles";
import type { VideoEditorService } from "./editor-service";
import type { VideoEditorProjectScope } from "./scope";

type Phase = NonNullable<AnalysisJob["phase"]>;

interface Job {
  id: string;
  workspaceKey: string;
  videoProjectId: string;
  kind: AnalysisKind;
  clipId: string;
  clipKey: string;
  settings: AnalysisSettings;
  status: AnalysisJob["status"];
  phase: Phase | null;
  progress: number | null;
  createdAt: number;
  updatedAt: number;
  rendererId: string | null;
  error: string | null;
  result: AnalysisResult | null;
  appliedRevision: number | null;
}

const workspaceKey = (scope: VideoEditorProjectScope) =>
  `${scope.projectId}\u0000${scope.workspaceId}`;

const resultCount = (result: AnalysisResult) =>
  (result.silences ?? result.cues ?? result.beats ?? []).length;

const isActive = (job: Job) => job.status === "queued" || job.status === "running";

function mediaClip(document: EditorDocument, clipId: string): MediaClip {
  const clip = document.clips.find((candidate) => candidate.id === clipId);
  if (!clip) throw new Error("VIDEO_EDITOR_CLIP_NOT_FOUND");
  if (clip.kind !== "media") throw new Error("VIDEO_EDITOR_CLIP_KIND");
  return clip;
}

/** The media clip and its asset, or null when either is gone. */
function audioClip(document: EditorDocument, clipId: string) {
  const clip = document.clips.find((candidate) => candidate.id === clipId);
  if (!clip || clip.kind !== "media") return null;
  const asset = document.assets.find((candidate) => candidate.id === clip.assetId);
  return asset ? { clip, asset } : null;
}

function currentClipKey(document: EditorDocument, clipId: string): string | null {
  const found = audioClip(document, clipId);
  return found ? analysisClipKey(found.clip, found.asset) : null;
}

function settingsFor(kind: AnalysisKind, input: AnalysisSettings): AnalysisSettings {
  const keys =
    kind === "silence"
      ? (["thresholdDb", "minSeconds", "paddingSeconds"] as const)
      : kind === "beats"
        ? (["sensitivity", "minGapSeconds"] as const)
        : ([] as const);
  const settings: AnalysisSettings = {};
  for (const key of keys) if (input[key] !== undefined) settings[key] = input[key];
  return settings;
}

/**
 * Detection jobs that the open panel runs. Kept in memory, so nothing about them reaches the
 * stored project: a restart drops them, and detection never edits, so starting again is safe.
 * Results are applied through the editor service, on the same revision check and history.
 */
export class AnalysisService {
  private readonly jobs = new Map<string, Job>();
  /** When a panel last asked for work, per workspace and video project. */
  private readonly panels = new Map<string, number>();

  constructor(
    private readonly editor: VideoEditorService,
    /** A `VIDEO_EDITOR_CAPTION_*` code when local recognition cannot run, else null. */
    private readonly captionBlocker: () => Promise<string | null>,
    private readonly now: () => number = () => Date.now(),
    private readonly id: () => string = randomUUID,
  ) {}

  private panelKey(job: { workspaceKey: string; videoProjectId: string }): string {
    return `${job.workspaceKey}\u0000${job.videoProjectId}`;
  }

  private panelOpen(job: Job): boolean {
    const seen = this.panels.get(this.panelKey(job));
    return seen !== undefined && this.now() - seen <= ANALYSIS_PANEL_PRESENT_MS;
  }

  private end(job: Job, status: "failed" | "cancelled" | "completed", error: string | null) {
    job.status = status;
    job.error = error;
    job.phase = null;
    job.progress = status === "completed" ? 1 : null;
    job.updatedAt = this.now();
  }

  private expire(): void {
    const now = this.now();
    for (const job of this.jobs.values()) {
      if (job.status === "running" && now - job.updatedAt > ANALYSIS_STALE_MS)
        this.end(job, "failed", "VIDEO_EDITOR_ANALYSIS_INTERRUPTED");
      else if (job.status === "queued" && now - job.createdAt > ANALYSIS_QUEUE_MS)
        this.end(job, "failed", "VIDEO_EDITOR_ANALYSIS_EXPIRED");
    }
    // Oldest finished jobs go first; waiting and running ones are never dropped.
    let surplus = this.jobs.size - MAX_KEPT_ANALYSES;
    for (const job of this.jobs.values()) {
      if (surplus <= 0) break;
      if (isActive(job)) continue;
      this.jobs.delete(job.id);
      surplus -= 1;
    }
  }

  private message(job: Job, editorOpen: boolean): string {
    if (job.status === "queued")
      return editorOpen
        ? "Waiting for the open editor to start it."
        : "Not running yet: no Video editor panel is showing this video project. Ask the person to open the Video editor in this workspace (desktop or browser app); it then starts by itself. It is dropped after 30 minutes.";
    if (job.status === "running") return "Running in the open editor. Check again shortly.";
    if (job.status === "cancelled") return "Cancelled.";
    if (job.status === "failed")
      return `Failed: ${job.error}. Nothing was changed; fix the cause and start again.`;
    if (job.appliedRevision !== null) return `Applied as revision ${job.appliedRevision}.`;
    return job.result && resultCount(job.result) > 0
      ? "Completed. Read the result, then use apply_video_analysis."
      : "Completed: nothing was found. For silence, raise thresholdDb or lower minSeconds; for beats, raise sensitivity.";
  }

  private view(job: Job): AnalysisJob {
    const editorOpen = this.panelOpen(job);
    return {
      id: job.id,
      kind: job.kind,
      clipId: job.clipId,
      videoProjectId: job.videoProjectId,
      status: job.status,
      phase: job.phase,
      progress: job.progress,
      settings: job.settings,
      createdAt: new Date(job.createdAt).toISOString(),
      updatedAt: new Date(job.updatedAt).toISOString(),
      error: job.error,
      message: this.message(job, editorOpen).slice(0, 300),
      editorOpen,
      found: job.result ? resultCount(job.result) : null,
      appliedRevision: job.appliedRevision,
    };
  }

  /** The job, only when it belongs to the caller's workspace. */
  private find(scope: VideoEditorProjectScope, jobId: string): Job {
    const job = this.jobs.get(jobId);
    if (!job || job.workspaceKey !== workspaceKey(scope))
      throw new Error("VIDEO_EDITOR_ANALYSIS_NOT_FOUND");
    return job;
  }

  async start(
    scope: VideoEditorProjectScope,
    context: PluginHandlerContext,
    input: { expectedRevision: number; clipId: string; kind: AnalysisKind } & AnalysisSettings,
  ): Promise<{ job: AnalysisJob }> {
    const snapshot = await this.editor.snapshot(scope, context);
    const { document } = snapshot;
    if (document.revision !== input.expectedRevision)
      throw new Error("VIDEO_EDITOR_REVISION_CONFLICT");
    const clip = mediaClip(document, input.clipId);
    const asset = document.assets.find((candidate) => candidate.id === clip.assetId);
    const blocker = audioBlocker(asset, clip);
    if (blocker) throw new Error(blocker);
    if (input.kind === "captions") {
      if (sourceSpan(clip) > CAPTION_MAX_CLIP_SECONDS)
        throw new Error("VIDEO_EDITOR_CAPTION_TOO_LONG");
      const unready = await this.captionBlocker();
      if (unready) throw new Error(unready);
    }
    const settings = settingsFor(input.kind, input);
    this.expire();
    const key = workspaceKey(scope);
    const videoProjectId = snapshot.videoProjectId ?? "main";
    const clipKey = analysisClipKey(clip, asset);
    const active = [...this.jobs.values()].filter(
      (job) => isActive(job) && job.workspaceKey === key,
    );
    const same = active.find(
      (job) =>
        job.videoProjectId === videoProjectId &&
        job.kind === input.kind &&
        job.clipKey === clipKey &&
        JSON.stringify(job.settings) === JSON.stringify(settings),
    );
    if (same) return { job: this.view(same) };
    if (active.length >= MAX_ACTIVE_ANALYSES) throw new Error("VIDEO_EDITOR_ANALYSIS_BUSY");
    const job: Job = {
      id: `analysis_${this.id().replace(/-/g, "")}`.slice(0, 64),
      workspaceKey: key,
      videoProjectId,
      kind: input.kind,
      clipId: clip.id,
      clipKey,
      settings,
      status: "queued",
      phase: null,
      progress: null,
      createdAt: this.now(),
      updatedAt: this.now(),
      rendererId: null,
      error: null,
      result: null,
      appliedRevision: null,
    };
    this.jobs.set(job.id, job);
    return { job: this.view(job) };
  }

  async get(
    scope: VideoEditorProjectScope,
    context: PluginHandlerContext,
    jobId?: string,
  ): Promise<{ jobs: AnalysisJob[]; result: AnalysisResult | null }> {
    await this.editor.authorize(scope, context);
    this.expire();
    if (jobId !== undefined) {
      const job = this.find(scope, jobId);
      return { jobs: [this.view(job)], result: job.result };
    }
    const key = workspaceKey(scope);
    const jobs = [...this.jobs.values()]
      .filter((job) => job.workspaceKey === key)
      .toReversed()
      .map((job) => this.view(job));
    return { jobs, result: null };
  }

  async cancel(
    scope: VideoEditorProjectScope,
    context: PluginHandlerContext,
    jobId: string,
  ): Promise<{ job: AnalysisJob }> {
    await this.editor.authorize(scope, context);
    this.expire();
    const job = this.find(scope, jobId);
    if (isActive(job)) this.end(job, "cancelled", null);
    return { job: this.view(job) };
  }

  /** The panel asking for work; this is also how the server knows a panel is open. */
  async claim(scope: VideoEditorProjectScope, context: PluginHandlerContext, rendererId: string) {
    await this.editor.authorize(scope, context);
    this.expire();
    const key = workspaceKey(scope);
    // The panel asks every couple of seconds; read the project only when a job may be waiting.
    const waiting = [...this.jobs.values()].some(
      (job) => job.status === "queued" && job.workspaceKey === key,
    );
    const named = scope.videoProjectId;
    const snapshot =
      waiting || named === undefined ? await this.editor.snapshot(scope, context) : null;
    const panel = this.panelKey({
      workspaceKey: key,
      videoProjectId: snapshot?.videoProjectId ?? named ?? "main",
    });
    this.panels.set(panel, this.now());
    if (!snapshot) return { work: null };
    for (const job of this.jobs.values()) {
      if (job.status !== "queued" || this.panelKey(job) !== panel) continue;
      const found = audioClip(snapshot.document, job.clipId);
      if (!found || analysisClipKey(found.clip, found.asset) !== job.clipKey) {
        this.end(job, "failed", "VIDEO_EDITOR_ANALYSIS_STALE");
        continue;
      }
      job.status = "running";
      job.phase = "loading";
      job.rendererId = rendererId;
      job.updatedAt = this.now();
      return {
        work: {
          jobId: job.id,
          kind: job.kind,
          clip: found.clip,
          asset: found.asset,
          settings: job.settings,
        },
      };
    }
    return { work: null };
  }

  /** The running job this panel holds, or null once it was cancelled or given up on. */
  private async held(
    scope: VideoEditorProjectScope,
    context: PluginHandlerContext,
    jobId: string,
    rendererId: string,
  ): Promise<Job | null> {
    await this.editor.authorize(scope, context);
    this.expire();
    const job = this.find(scope, jobId);
    if (job.status !== "running" || job.rendererId !== rendererId) return null;
    this.panels.set(this.panelKey(job), this.now());
    return job;
  }

  async heartbeat(
    scope: VideoEditorProjectScope,
    context: PluginHandlerContext,
    input: { jobId: string; rendererId: string; phase: Phase; progress: number | null },
  ): Promise<{ running: boolean }> {
    const job = await this.held(scope, context, input.jobId, input.rendererId);
    if (!job) return { running: false };
    job.phase = input.phase;
    job.progress = input.progress;
    job.updatedAt = this.now();
    return { running: true };
  }

  async complete(
    scope: VideoEditorProjectScope,
    context: PluginHandlerContext,
    input: { jobId: string; rendererId: string; result: AnalysisResult },
  ): Promise<{ accepted: boolean }> {
    const job = await this.held(scope, context, input.jobId, input.rendererId);
    if (!job) return { accepted: false };
    const { result } = input;
    job.result =
      job.kind === "silence"
        ? { silences: result.silences ?? [] }
        : job.kind === "captions"
          ? { cues: result.cues ?? [] }
          : { beats: result.beats ?? [] };
    this.end(job, "completed", null);
    return { accepted: true };
  }

  async fail(
    scope: VideoEditorProjectScope,
    context: PluginHandlerContext,
    input: { jobId: string; rendererId: string; error: string },
  ): Promise<{ accepted: boolean }> {
    const job = await this.held(scope, context, input.jobId, input.rendererId);
    if (!job) return { accepted: false };
    this.end(job, "failed", input.error);
    return { accepted: true };
  }

  async apply(
    scope: VideoEditorProjectScope,
    context: PluginHandlerContext,
    input: {
      jobId: string;
      expectedRevision: number;
      exclude?: number[] | undefined;
      ripple?: boolean | undefined;
    },
  ): Promise<{ revision: number; applied: number; job: AnalysisJob }> {
    await this.editor.authorize(scope, context);
    this.expire();
    const job = this.find(scope, input.jobId);
    if (job.status !== "completed" || !job.result)
      throw new Error("VIDEO_EDITOR_ANALYSIS_NOT_READY");
    const result = job.result;
    const skipped = new Set(input.exclude);
    const kept = <T>(items: readonly T[] | undefined) =>
      (items ?? []).filter((_, index) => !skipped.has(index));
    let applied = 0;
    const snapshot = await this.editor.applyGroup(
      { ...scope, videoProjectId: job.videoProjectId },
      context,
      input.expectedRevision,
      "agent",
      (document): { operations: EditorOperation[]; label: string } => {
        if (currentClipKey(document, job.clipId) !== job.clipKey)
          throw new Error(
            job.appliedRevision === null
              ? "VIDEO_EDITOR_ANALYSIS_STALE"
              : "VIDEO_EDITOR_ANALYSIS_APPLIED",
          );
        if (job.kind === "silence") {
          const spans = kept(result.silences);
          applied = spans.length;
          return {
            operations:
              spans.length > 0 ? [silenceOperation(job.clipId, spans, input.ripple ?? true)] : [],
            label: `Remove ${spans.length} silence${spans.length === 1 ? "" : "s"}`,
          };
        }
        if (job.kind === "captions") {
          // Compared as add_subtitle stores them: times to the millisecond, text trimmed.
          const cueKey = (cue: { start: number; end: number; text: string }) =>
            `${roundTime(cue.start)}|${roundTime(cue.end)}|${cue.text.trim()}`;
          const existing = document.subtitles ?? [];
          const present = new Set(existing.map(cueKey));
          const cues = kept(result.cues).filter((cue) => !present.has(cueKey(cue)));
          if (existing.length + cues.length > MAX_SUBTITLE_CUES)
            throw new Error("VIDEO_EDITOR_CAPTION_LIMIT");
          applied = cues.length;
          return {
            operations: cues.length > 0 ? [captionOperation(cues)] : [],
            label: `Add ${cues.length} caption${cues.length === 1 ? "" : "s"}`,
          };
        }
        const markers = document.markers ?? [];
        // A beat that already has a marker on it is left alone.
        const fresh = kept(result.beats).filter(
          (time) => !markers.some((marker) => Math.abs(marker.time - time) < 0.005),
        );
        const room = MAX_MARKERS - markers.length;
        if (fresh.length > 0 && room <= 0) throw new Error("VIDEO_EDITOR_MARKER_LIMIT");
        const times = fresh.slice(0, room);
        applied = times.length;
        return {
          operations: beatOperations(times),
          label: `Add ${times.length} beat marker${times.length === 1 ? "" : "s"}`,
        };
      },
    );
    if (applied > 0) job.appliedRevision = snapshot.document.revision;
    return { revision: snapshot.document.revision, applied, job: this.view(job) };
  }
}
