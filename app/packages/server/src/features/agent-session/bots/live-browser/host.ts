import {
  SongLiveBrowserRequestSchema,
  downgradeRecorded,
  type SongLiveBrowserRequest,
  type SongLiveBrowserResult,
  type SongTeachDraft,
  type SongTeachDraftSummary,
} from "@getpaseo/protocol/song-live-browser";
import { LiveBrowserError, type LiveBrowserAccess, type LiveFrame } from "./contracts.js";
import type { LiveFrameStore } from "./frames.js";
import type { LiveBrowserControl } from "./control.js";
import type { LiveBrowserSessionService } from "./session.js";
import type { TeachRecorder, TeachStopResult } from "../teach-recorder/recorder.js";
import type { AgentBrowserActivity } from "../../agent-browser-preview/index.js";

export interface BotsLiveBrowserHostPorts {
  session: LiveBrowserSessionService;
  control: LiveBrowserControl;
  frames: LiveFrameStore;
  /** Same grant check the session uses; stored history also requires a currently granted tab. */
  grantActive(botId: string): Promise<boolean>;
  /** Teach-by-recording (ADR-0182). Absent when the host cannot record. */
  recorder?: TeachRecorder;
  /** The tab each agent is driving now (ADR-0362). Absent when the host cannot tell. */
  activity?: Pick<AgentBrowserActivity, "view">;
}

/** Wire dispatcher for `song.live-browser.request`. Owner access is checked before parsing. */
export class BotsLiveBrowserHost {
  constructor(private readonly ports: BotsLiveBrowserHostPorts) {}

  /** Ends the streams of one closed connection. */
  async closeSession(sessionId: string): Promise<void> {
    await this.ports.recorder?.endConnection(sessionId);
    return this.ports.session.closeSession(sessionId);
  }

  // eslint-disable-next-line complexity -- one authenticated dispatcher; each action is a small, audited case.
  async request(
    access: LiveBrowserAccess,
    raw: unknown,
    sessionId: string,
  ): Promise<SongLiveBrowserResult> {
    if (!access.ownerAllowed()) throw new LiveBrowserError("SONG_LIVE_DENIED");
    const parsed = SongLiveBrowserRequestSchema.safeParse(raw);
    if (!parsed.success) throw new LiveBrowserError("SONG_LIVE_INVALID");
    const req = parsed.data;
    return req.action === "preview"
      ? this.preview(access, req.botId)
      : this.apply(access, req, sessionId);
  }

  private async apply(
    access: LiveBrowserAccess,
    req: Exclude<SongLiveBrowserRequest, { action: "preview" }>,
    sessionId: string,
  ): Promise<SongLiveBrowserResult> {
    const { session, control } = this.ports;
    const ref = { botId: req.botId };
    let frame: LiveFrame | null = null;
    let paused: "secret" | null = null;
    let stopped: TeachStopResult | undefined;
    let teachDrafts: SongTeachDraftSummary[] | undefined;
    let teachDraft: SongTeachDraft | undefined;
    switch (req.action) {
      case "state":
        break;
      case "screenshot":
        try {
          frame = await session.screenshot(access, ref);
        } catch (error) {
          // A focused secret field withholds the page: report it, not a failure.
          if (!(error instanceof LiveBrowserError && error.code === "SONG_LIVE_PAUSED"))
            throw error;
          paused = "secret";
        }
        break;
      case "take":
        await session.take(access, sessionId, ref);
        break;
      case "cancel":
        // The Owner declines a waiting request: the Bot stops waiting now. Taking control and
        // handing back remain the path for a person who does the step.
        control.cancel(req.botId);
        break;
      case "release":
        await this.endRecordingForRelease(req.botId, access.principalId);
        await session.release(access, ref, req.expectedGeneration);
        break;
      case "acknowledge":
        await control.acknowledgeRecovery(req.botId);
        break;
      case "pull_frame":
        frame = await session.pullFrame(access, sessionId, ref);
        break;
      case "ack":
        await session.ack(access, sessionId, ref, req.frameId);
        break;
      case "input":
        await session.input(access, sessionId, ref, req.event);
        break;
      case "stored_frame":
        if (!(await this.ports.grantActive(req.botId).catch(() => false)))
          throw new LiveBrowserError("SONG_LIVE_REVOKED");
        frame = await this.ports.frames.nearest(req.botId, req.at);
        break;
      case "teach_list":
        teachDrafts = await this.teach(access, "list", req.botId);
        break;
      case "teach_get":
        teachDraft = await this.teach(access, "get", req.botId, req.draftId);
        break;
      case "teach_delete":
        await this.teach(access, "delete", req.botId, req.draftId);
        break;
      default:
        // record_start and record_stop (ADR-0182).
        stopped = await this.record(access, sessionId, req.action, req.botId);
    }
    const current = session.state(access, ref);
    // COMPAT(botLiveBrowserGeneration): only clients that advertise it may receive the key (ADR-0167).
    const state = access.supportsGeneration?.()
      ? { ...current, generation: control.epoch(req.botId) }
      : current;
    return {
      state,
      heldByYou: state.holder === "human" && state.heldBy === access.principalId,
      interactive: session.interactive,
      paused: paused ?? session.paused(req.botId),
      frame: frame && { ...frame },
      ...this.recordingKeys(access, req.botId, stopped),
      ...(teachDrafts ? { teachDrafts } : {}),
      ...(teachDraft ? { teachDraft } : {}),
    };
  }

  /**
   * The tab an agent (`botId` carries its id) is driving, with one frame (ADR-0362). No computer
   * grant: the agent drove this tab itself. Nothing while a person holds the browser.
   */
  private async preview(
    access: LiveBrowserAccess,
    agentId: string,
  ): Promise<SongLiveBrowserResult> {
    const { session, activity } = this.ports;
    if (!activity) throw new LiveBrowserError("SONG_LIVE_UNAVAILABLE");
    const held = () => session.state(access, { botId: agentId }).holder === "human";
    const view = held() ? null : await activity.view(agentId);
    // Owner access or the holder may have changed while the frame was produced.
    if (!access.ownerAllowed()) throw new LiveBrowserError("SONG_LIVE_DENIED");
    const state = session.state(access, { botId: agentId });
    const shown = view && !held() ? view : null;
    return {
      state,
      heldByYou: state.holder === "human" && state.heldBy === access.principalId,
      interactive: false,
      paused: shown?.paused ?? null,
      frame: shown?.frame ?? null,
      preview: shown?.preview ?? null,
    };
  }

  /** Teach-by-recording (ADR-0182). Owner-checked by the caller; the recorder re-checks that this Owner holds control. */
  private async record(
    access: LiveBrowserAccess,
    sessionId: string,
    action: "record_start" | "record_stop",
    botId: string,
  ): Promise<TeachStopResult | undefined> {
    const recorder = this.ports.recorder;
    if (!recorder || access.supportsRecorder?.() !== true)
      throw new LiveBrowserError("SONG_LIVE_INVALID");
    if (action === "record_start") {
      await recorder.start(access, sessionId, botId);
      return undefined;
    }
    return recorder.stop(access, botId);
  }

  /** COMPAT(songTeachDrafts, ADR-0162): draft list/get/delete exist only on a host and client that advertise it. */
  private async teach(
    access: LiveBrowserAccess,
    action: "list",
    botId: string,
  ): Promise<SongTeachDraftSummary[]>;
  private async teach(
    access: LiveBrowserAccess,
    action: "get",
    botId: string,
    draftId: string,
  ): Promise<SongTeachDraft>;
  private async teach(
    access: LiveBrowserAccess,
    action: "delete",
    botId: string,
    draftId: string,
  ): Promise<void>;
  private async teach(
    access: LiveBrowserAccess,
    action: "list" | "get" | "delete",
    botId: string,
    draftId?: string,
  ): Promise<SongTeachDraftSummary[] | SongTeachDraft | void> {
    const recorder = this.ports.recorder;
    if (!recorder || access.supportsDrafts?.() !== true)
      throw new LiveBrowserError("SONG_LIVE_INVALID");
    if (action === "list") return recorder.listDrafts(access, botId);
    if (!draftId) throw new LiveBrowserError("SONG_TEACH_DRAFT_NOT_FOUND");
    if (action === "get") return recorder.getDraft(access, botId, draftId);
    await recorder.deleteDraft(access, botId, draftId);
  }

  /** A recording ends with the hold: take what the page holds, then hand back. */
  private async endRecordingForRelease(botId: string, principalId: string): Promise<void> {
    await this.ports.recorder?.endForRelease(botId, principalId).catch(() => undefined);
  }

  /** COMPAT(songTeachRecorder): only clients that advertise it may receive these keys (ADR-0182). */
  private recordingKeys(
    access: LiveBrowserAccess,
    botId: string,
    stopped: TeachStopResult | undefined,
  ): Pick<SongLiveBrowserResult, "recording" | "recorded" | "teachDraftSummary"> {
    const recorder = this.ports.recorder;
    if (!recorder || access.supportsRecorder?.() !== true) return {};
    const recording = recorder.state(botId, access.principalId);
    if (!stopped) return recording ? { recording } : {};
    // A client that predates the lesson model receives the v1 step projection, never a `scroll` or
    // `selectors` field its strict schema would reject.
    const { draft: _draft, ...recordingOnly } = stopped;
    const recorded =
      access.supportsDrafts?.() === true ? recordingOnly : downgradeRecorded(recordingOnly);
    return {
      ...(recording ? { recording } : {}),
      recorded,
      ...(access.supportsDrafts?.() === true && stopped.draft
        ? { teachDraftSummary: stopped.draft }
        : {}),
    };
  }
}
