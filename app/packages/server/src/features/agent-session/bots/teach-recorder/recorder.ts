import { randomBytes } from "node:crypto";
import type {
  SongLiveRecordedStep,
  SongLiveRecordingSchema,
  SongLiveRecordedSchema,
  SongTeachDraft,
  SongTeachDraftSummary,
} from "@getpaseo/protocol/song-live-browser";
import type { z } from "zod";
import { LiveBrowserError, type LiveBrowserAccess } from "../live-browser/contracts.js";
import type { LiveBrowserControlState } from "../live-browser/contracts.js";
import { collectorSource, parseCollectorBatch } from "./collector.js";
import type { TeachDraftStore } from "./drafts.js";
import {
  MAX_STEPS,
  RECORDING_MAX_BYTES,
  buildStep,
  isAuthPage,
  safeDescription,
  scrubStepValues,
  scrubUrl,
  stepsBytes,
  typedValueOf,
  type RawEvent,
} from "./redaction.js";

export type Recording = z.infer<typeof SongLiveRecordingSchema>;
export type Recorded = z.infer<typeof SongLiveRecordedSchema>;
type EndReason = Recorded["reason"];

/** What `record_stop` returns: the v1-safe recording plus the Owner-only draft summary, when kept. */
export interface TeachStopResult extends Recorded {
  draft: SongTeachDraftSummary | null;
}

export const RECORD_POLL_MS = 400;
export const RECORD_MAX_MS = 15 * 60 * 1000;
export const RECORD_KEEP_MS = 10 * 60 * 1000;
const MAX_POLL_FAILURES = 5;

export interface TeachRecorderPorts {
  control: { get(botId: string): LiveBrowserControlState };
  grantActive(botId: string): Promise<boolean>;
  /** The broker `evaluate` command on the bot's granted tab; resolves with its `resultJson`. */
  evaluate(botId: string, functionSource: string): Promise<string>;
  /** False unless the host withholds secrets and can run the collector. Recording is then unavailable, not degraded. */
  supported(): boolean;
  /** Owner-only draft store (ADR-0162). Absent on a host that cannot keep a lesson. */
  drafts?: TeachDraftStore;
  now?(): number;
  /** Test seam; defaults to an unref'd setInterval. */
  schedule?(run: () => void, ms: number): () => void;
}

interface Session {
  botId: string;
  principalId: string;
  connection: string;
  nonce: string;
  startedAt: number;
  steps: SongLiveRecordedStep[];
  truncated: boolean;
  lastUrl: string | null;
  authOrigin: string | null;
  failures: number;
  busy: boolean;
  lastEventAt: number | null;
  leftTab: boolean;
  /** In-memory only: entered values used to scrub echoes from names and selectors. Never persisted. */
  typedValues: string[];
  cancel: () => void;
  ended: EndReason | null;
}

interface Finished {
  principalId: string;
  recorded: Recorded;
  draft: SongTeachDraftSummary | null;
  draftError: string | null;
  expiresAt: number;
}

/**
 * Teach-by-recording (ADR-0182). One in-memory recording per bot, bound to the Owner who holds take control.
 * Nothing is written to disk or logged. The steps leave only in the reply to the same Owner's `record_stop`,
 * and are then reviewable text in that Owner's own composer. No agent tool, schedule or Bot can start,
 * read or stop a recording: the only entry is the Owner-checked `song.live-browser.request`.
 */
export class TeachRecorder {
  private readonly sessions = new Map<string, Session>();
  private readonly finished = new Map<string, Finished>();
  private readonly now: () => number;

  constructor(private readonly ports: TeachRecorderPorts) {
    this.now = ports.now ?? Date.now;
  }

  /** Public state for the holder who is recording; others never see another person's recording. */
  state(botId: string, principalId: string): Recording | undefined {
    const session = this.sessions.get(botId);
    if (!session) {
      // A recording that ended with the hold (release, revoke) waits for the same Owner to collect it.
      const done = this.finished.get(botId);
      if (!done || done.principalId !== principalId) return undefined;
      return {
        active: false,
        steps: done.recorded.steps.length,
        truncated: done.recorded.truncated,
        startedAt: 0,
      };
    }
    if (session.principalId !== principalId) return undefined;
    return {
      active: true,
      steps: session.steps.length,
      truncated: session.truncated,
      startedAt: session.startedAt,
    };
  }

  async start(access: LiveBrowserAccess, connection: string, botId: string): Promise<void> {
    this.assertHolder(access, botId);
    const existing = this.sessions.get(botId);
    if (existing) {
      if (existing.principalId === access.principalId) return;
      throw new LiveBrowserError("SONG_LIVE_HELD_BY_OTHER");
    }
    if (!this.ports.supported()) throw new LiveBrowserError("SONG_LIVE_RECORD_UNAVAILABLE");
    if (!(await this.ports.grantActive(botId).catch(() => false)))
      throw new LiveBrowserError("SONG_LIVE_REVOKED");
    this.finished.delete(botId);
    const session: Session = {
      botId,
      principalId: access.principalId,
      connection,
      nonce: randomBytes(12).toString("hex"),
      startedAt: this.now(),
      steps: [],
      truncated: false,
      lastUrl: null,
      authOrigin: null,
      failures: 0,
      busy: false,
      lastEventAt: null,
      leftTab: false,
      typedValues: [],
      cancel: () => undefined,
      ended: null,
    };
    // The first poll installs the collector. If it cannot, nothing is recorded and the Owner is told.
    const installed = await this.poll(session, "poll");
    if (!installed) throw new LiveBrowserError("SONG_LIVE_RECORD_UNAVAILABLE");
    // The hold may have ended while the collector was installed.
    this.assertHolder(access, botId);
    this.sessions.set(botId, session);
    const schedule = this.ports.schedule ?? defaultSchedule;
    session.cancel = schedule(() => void this.tick(session), RECORD_POLL_MS);
  }

  /** Ends the recording and returns what was kept. Only the Owner who recorded it may collect it. */
  async stop(access: LiveBrowserAccess, botId: string): Promise<TeachStopResult> {
    const session = this.sessions.get(botId);
    if (session) {
      if (session.principalId !== access.principalId)
        throw new LiveBrowserError("SONG_LIVE_NOT_HOLDER");
      await this.finish(session, "stopped", true);
    }
    const done = this.finished.get(botId);
    if (!done || done.principalId !== access.principalId)
      throw new LiveBrowserError("SONG_LIVE_NOT_HOLDER");
    this.finished.delete(botId);
    if (done.draftError) throw new LiveBrowserError("SONG_TEACH_STORAGE_UNAVAILABLE");
    return { ...done.recorded, draft: done.draft };
  }

  /** Owner-only drafts. The live-browser dispatcher has already checked `ownerAllowed()`. */
  async listDrafts(access: LiveBrowserAccess, botId: string): Promise<SongTeachDraftSummary[]> {
    if (!access.ownerAllowed()) throw new LiveBrowserError("SONG_LIVE_DENIED");
    const drafts = this.ports.drafts;
    if (!drafts) throw new LiveBrowserError("SONG_LIVE_RECORD_UNAVAILABLE");
    try {
      return await drafts.list(access.principalId, botId);
    } catch {
      throw new LiveBrowserError("SONG_TEACH_STORAGE_UNAVAILABLE");
    }
  }

  async getDraft(
    access: LiveBrowserAccess,
    botId: string,
    draftId: string,
  ): Promise<SongTeachDraft> {
    if (!access.ownerAllowed()) throw new LiveBrowserError("SONG_LIVE_DENIED");
    const drafts = this.ports.drafts;
    if (!drafts) throw new LiveBrowserError("SONG_LIVE_RECORD_UNAVAILABLE");
    let draft: SongTeachDraft | null;
    try {
      draft = await drafts.get(access.principalId, botId, draftId);
    } catch {
      throw new LiveBrowserError("SONG_TEACH_STORAGE_UNAVAILABLE");
    }
    if (!draft) throw new LiveBrowserError("SONG_TEACH_DRAFT_NOT_FOUND");
    return draft;
  }

  async deleteDraft(access: LiveBrowserAccess, botId: string, draftId: string): Promise<void> {
    if (!access.ownerAllowed()) throw new LiveBrowserError("SONG_LIVE_DENIED");
    const drafts = this.ports.drafts;
    if (!drafts) throw new LiveBrowserError("SONG_LIVE_RECORD_UNAVAILABLE");
    const removed = await drafts.delete(access.principalId, botId, draftId).catch(() => {
      throw new LiveBrowserError("SONG_TEACH_DELETE_FAILED");
    });
    if (!removed) throw new LiveBrowserError("SONG_TEACH_DRAFT_NOT_FOUND");
  }

  /** The Owner is handing control back: take what the page holds first, then end. */
  async endForRelease(botId: string, principalId: string): Promise<void> {
    const session = this.sessions.get(botId);
    if (session?.principalId === principalId) await this.finish(session, "released", true);
  }

  /** Grant revoked, hold interrupted, role downgraded, connection closed or host stopping. */
  async end(botId: string, reason: EndReason = "ended"): Promise<void> {
    const session = this.sessions.get(botId);
    if (session) await this.finish(session, reason, false);
  }

  async endConnection(connection: string): Promise<void> {
    for (const session of Array.from(this.sessions.values()))
      if (session.connection === connection) await this.finish(session, "ended", false);
  }

  /** True while any recording is active (for the revocation sweep and disposal). */
  active(): string[] {
    return Array.from(this.sessions.keys());
  }

  async dispose(): Promise<void> {
    for (const session of Array.from(this.sessions.values()))
      await this.finish(session, "ended", false);
    this.finished.clear();
  }

  /** Drops a kept recording that no one collected. */
  sweep(): void {
    const at = this.now();
    for (const [botId, done] of this.finished)
      if (done.expiresAt <= at) this.finished.delete(botId);
  }

  private assertHolder(access: LiveBrowserAccess, botId: string): void {
    if (!access.ownerAllowed()) throw new LiveBrowserError("SONG_LIVE_DENIED");
    const state = this.ports.control.get(botId);
    if (state.holder !== "human" || state.heldBy !== access.principalId)
      throw new LiveBrowserError("SONG_LIVE_NOT_HOLDER");
  }

  private holdIntact(session: Session): boolean {
    const state = this.ports.control.get(session.botId);
    return state.holder === "human" && state.heldBy === session.principalId;
  }

  private async tick(session: Session): Promise<void> {
    if (session.ended || session.busy) return;
    if (!this.holdIntact(session)) return void (await this.finish(session, "ended", false));
    if (this.now() - session.startedAt > RECORD_MAX_MS)
      return void (await this.finish(session, "limit", true));
    if (!(await this.ports.grantActive(session.botId).catch(() => false)))
      return void (await this.finish(session, "ended", false));
    if (!(await this.poll(session, "poll"))) {
      session.failures += 1;
      if (session.failures >= MAX_POLL_FAILURES) await this.finish(session, "unavailable", false);
    } else session.failures = 0;
    // The Owner switched away from the Bot's tab: the lesson ends there and keeps what it has.
    if (session.leftTab && !session.ended) await this.finish(session, "navigated", true);
    if (session.truncated && !session.ended) await this.finish(session, "limit", true);
  }

  /** One collector round trip. Returns false when the page could not be read. Fail closed: nothing is kept. */
  private async poll(session: Session, action: "poll" | "stop"): Promise<boolean> {
    if (session.busy) return true;
    session.busy = true;
    try {
      const source = collectorSource(session.nonce, action);
      const raw = await this.ports.evaluate(session.botId, source);
      // A hold that ended while the page was read must not contribute steps taken after it.
      if (session.ended || (this.sessions.has(session.botId) && !this.holdIntact(session)))
        return true;
      const batch = parseCollectorBatch(raw);
      if (!batch) return false;
      this.absorb(session, batch);
      return true;
    } catch {
      return false;
    } finally {
      session.busy = false;
    }
  }

  private absorb(
    session: Session,
    batch: NonNullable<ReturnType<typeof parseCollectorBatch>>,
  ): void {
    const url = scrubUrl(batch.href);
    const auth = url ? isAuthPage(url.path, batch.hasPassword) : batch.hasPassword;
    if (batch.dropped > 0) session.truncated = true;
    if (batch.hidden === true) session.leftTab = true;
    const add = (step: SongLiveRecordedStep | null) => {
      if (!step) return;
      const previous = session.steps[session.steps.length - 1];
      if (
        previous &&
        step.kind === "key" &&
        previous.kind === "key" &&
        previous.value === step.value
      )
        return;
      if (session.steps.length >= MAX_STEPS) {
        session.truncated = true;
        return;
      }
      const candidate = [...session.steps, step];
      if (stepsBytes(candidate) > RECORDING_MAX_BYTES) {
        session.truncated = true;
        return;
      }
      session.steps = candidate;
    };
    if (url && url.url !== session.lastUrl) {
      session.lastUrl = url.url;
      if (auth) {
        // Sign-in and payment pages: the origin only, once per visit; the skill depends on a saved login.
        if (session.authOrigin !== url.origin) add({ kind: "sign_in_required", url: url.origin });
        session.authOrigin = url.origin;
      } else {
        session.authOrigin = null;
        add(
          scrubStepValues(
            {
              kind: "navigate",
              url: url.url,
              name: safeDescription(batch.title, 80) || undefined,
            },
            session.typedValues,
          ),
        );
      }
    } else if (!auth) session.authOrigin = null;
    for (const event of batch.events) {
      if (event.at !== undefined && session.lastEventAt !== null) {
        const gap = event.at - session.lastEventAt;
        // A pause longer than 1 second is a hint the next action waited for the page. Cap it.
        if (!auth && gap >= 1000 && gap <= RECORD_MAX_MS)
          add({ kind: "wait", value: String(Math.min(10_000, Math.round(gap))) });
      }
      if (event.at !== undefined) session.lastEventAt = event.at;
      this.rememberValue(session, event);
      const step = buildStep(event, auth);
      add(step ? scrubStepValues(step, session.typedValues) : null);
    }
  }

  /** Keep an entered value in memory only, and remove any echo from steps already recorded. */
  private rememberValue(session: Session, event: RawEvent): void {
    const typed = typedValueOf(event);
    if (!typed || session.typedValues.includes(typed)) return;
    session.typedValues.push(typed);
    if (session.typedValues.length > 64) session.typedValues.shift();
    session.steps = session.steps.map((step) => scrubStepValues(step, [typed]));
  }

  private async finish(session: Session, reason: EndReason, final: boolean): Promise<void> {
    if (session.ended) return;
    session.ended = reason;
    session.cancel();
    this.sessions.delete(session.botId);
    // A final read takes what the page still holds; a revoked or interrupted hold takes nothing more.
    const mayRead = final && this.holdIntactAfterEnd(session);
    session.ended = null;
    if (mayRead) {
      this.sessions.set(session.botId, session);
      await this.poll(session, "stop").catch(() => false);
      this.sessions.delete(session.botId);
    } else {
      // Best effort: take the listeners out of the page. Whatever they hold is discarded.
      void this.ports
        .evaluate(session.botId, collectorSource(session.nonce, "stop"))
        .catch(() => undefined);
    }
    session.ended = reason;
    const recorded: Recorded = {
      steps: session.steps,
      truncated: session.truncated,
      reason,
    };
    let draft: SongTeachDraftSummary | null = null;
    let draftError: string | null = null;
    if (this.ports.drafts) {
      try {
        draft = await this.ports.drafts.save({
          botId: session.botId,
          ownerId: session.principalId,
          steps: recorded.steps,
          truncated: recorded.truncated,
          reason,
        });
      } catch {
        // A storage failure never keeps an unredacted fallback: the steps stay in memory for this Owner.
        draftError = "SONG_TEACH_STORAGE_UNAVAILABLE";
      }
    }
    this.finished.set(session.botId, {
      principalId: session.principalId,
      expiresAt: this.now() + RECORD_KEEP_MS,
      recorded,
      draft,
      draftError,
    });
    const sweep = this.ports.schedule ?? defaultSchedule;
    const cancel = sweep(() => {
      this.sweep();
      cancel();
    }, RECORD_KEEP_MS + 1000);
  }

  private holdIntactAfterEnd(session: Session): boolean {
    return this.holdIntact(session);
  }
}

function defaultSchedule(run: () => void, ms: number): () => void {
  const timer = setInterval(run, ms);
  (timer as unknown as { unref?: () => void }).unref?.();
  return () => clearInterval(timer);
}
