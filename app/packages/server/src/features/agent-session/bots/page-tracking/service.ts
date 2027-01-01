/**
 * The Owner-only Tracking service: records, the check, the timer, the run audit and the note.
 *
 * Authority. Every request needs an Owner access (`actor: "owner"` and `current()`), checked again
 * for the Bot named by a create. There is no agent entry: no tool calls `execute`, and a Viewer
 * session never reaches it (`daemon.manage` on the wire message, `allows("tracking")` in the session
 * handler). A check reads only through `./access.ts` (public reader, then an existing connection,
 * then the Bot's own granted browser), writes a run-audit row before it reads, and stops at
 * "Needs sign-in" instead of retrying. No password, cookie or token is ever an input, a field or a
 * log entry here.
 *
 * Recovery (portions Copyright (c) 2026 OpenFuse contributors, MIT): the outcome, the new
 * baseline and the note are committed in ONE write, the note is delivered after and de-duplicated
 * by its key, an undelivered note is delivered again on the next tick, a pause, resume or remove
 * during a check is never undone by that check, and five failed checks in a row pause the
 * Tracking with one note.
 */
import { randomUUID } from "node:crypto";
import {
  BOT_TRACKING_MAX_PER_BOT,
  BOT_TRACKING_MAX_TOTAL,
  BotTrackingRequestSchema,
  type BotTracking,
  type BotTrackingCheckResult,
  type BotTrackingInput,
  type BotTrackingOutcome,
  type BotTrackingResult,
} from "@getpaseo/protocol/bot-tracking";
import { isPublicPageAddress, publicPageUrl } from "../../../../integrations/public-pages/index.js";
import type { BotsRunBinding, BotsRunInitiator } from "../run-audit/index.js";
import { maskCredentials } from "../run-audit/redact.js";
import { decideCheck, boundedExcerpt } from "./condition.js";
import { readTrackedPage, type AccessPorts, type TrackedRead } from "./access.js";
import {
  TrackingStateSchema,
  type TrackingRecord,
  type TrackingState,
  type TrackingStore,
} from "./store.js";

/** A failing watch pauses at the fifth failed check in a row. */
export const TRACKING_PAUSE_AFTER_FAILURES = 5;
export const TRACKING_CHECK_TIMEOUT_MS = 60_000;
export const TRACKING_TICK_MS = 60_000;

export class TrackingError extends Error {
  constructor(
    readonly code:
      | "BOT_TRACKING_DENIED"
      | "BOT_TRACKING_INVALID"
      | "BOT_TRACKING_LIMIT"
      | "BOT_TRACKING_NOT_FOUND"
      | "BOT_TRACKING_BUSY"
      | "BOT_TRACKING_UNAVAILABLE",
  ) {
    super(code);
    this.name = "TrackingError";
  }
}

export interface TrackingOwnerAccess {
  actor: "owner" | "agent";
  current(): boolean;
}

export interface TrackingPorts {
  store: TrackingStore;
  /** True when the Bot exists, is Owner-bound and may be used now. */
  authorizeBot(botId: string): Promise<boolean>;
  /** A paused Bot: scheduled checks wait. Checks the Owner starts still run. */
  held?(botId: string): Promise<boolean>;
  access: AccessPorts;
  /** One note in the Bot's own conversation, through the existing notification row. */
  notify(botId: string, text: string): Promise<void>;
  audit: {
    startRun(binding: BotsRunBinding): Promise<string>;
    failRun(runId: string, reason: unknown): Promise<void>;
  };
  /** Raises the existing live-browser help request so the Owner can sign in. Absent: unavailable. */
  requestSignIn?(
    botId: string,
    url: string,
    initiator: BotsRunInitiator,
    reason: string,
  ): Promise<"requested" | "unavailable">;
  now?: () => number;
  newId?: () => string;
  log?(entry: Record<string, unknown>, message: string): void;
}

const URL_SECRET_NAME =
  /(?:token|secret|passw(?:or)?d|passwd|pass[-_]?phrase|api[_-]?key|apikey|auth|sig|session|credential|bearer|jwt|key)/i;

/** A page address the Owner may track: public syntax and no credential-shaped parts. */
export function trackingUrl(input: string): string {
  let url: URL;
  try {
    url = publicPageUrl(input.trim());
  } catch {
    throw new TrackingError("BOT_TRACKING_INVALID");
  }
  // The reader checks every address again when it resolves; a private literal is refused here too.
  if (/^[0-9.]+$/.test(url.hostname) && !isPublicPageAddress(url.hostname))
    throw new TrackingError("BOT_TRACKING_INVALID");
  for (const [name, value] of url.searchParams) {
    if (URL_SECRET_NAME.test(name) || maskCredentials(value) !== value || value.length > 120)
      throw new TrackingError("BOT_TRACKING_INVALID");
  }
  return url.href;
}

const fail = (code: ConstructorParameters<typeof TrackingError>[0]): never => {
  throw new TrackingError(code);
};

export class BotsTrackingService {
  private state: TrackingState | null = null;
  private tail: Promise<unknown> = Promise.resolve();
  private readonly running = new Map<string, AbortController>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private ticking = false;
  private disposed = false;
  private readonly now: () => number;
  private readonly newId: () => string;

  constructor(private readonly ports: TrackingPorts) {
    this.now = ports.now ?? Date.now;
    this.newId = ports.newId ?? randomUUID;
  }

  // -- storage ---------------------------------------------------------------------------------

  private async load(): Promise<TrackingState> {
    if (this.state) return this.state;
    const raw = await this.ports.store.load();
    if (raw === null) return (this.state = { version: 1, records: [] });
    const parsed = TrackingStateSchema.safeParse(raw);
    // A damaged store is reported, never replaced with an empty list.
    if (!parsed.success) fail("BOT_TRACKING_UNAVAILABLE");
    return (this.state = parsed.data!);
  }

  /** One writer: reads, applies and saves in order. A save that fails leaves the old state. */
  private mutate<T>(apply: (records: TrackingRecord[]) => T): Promise<T> {
    const run = this.tail.then(async () => {
      const current = await this.load();
      const draft: TrackingState = structuredClone(current);
      const result = apply(draft.records);
      try {
        await this.ports.store.save(draft);
      } catch (error) {
        if (error instanceof Error && error.message === "BOT_TRACKING_LIMIT")
          fail("BOT_TRACKING_LIMIT");
        return fail("BOT_TRACKING_UNAVAILABLE");
      }
      this.state = draft;
      return result;
    });
    this.tail = run.catch(() => undefined);
    return run;
  }

  private view(record: TrackingRecord): BotTracking {
    return {
      id: record.id,
      botId: record.botId,
      title: record.title,
      url: record.url,
      condition: record.condition,
      intervalMinutes: record.intervalMinutes,
      status: record.status,
      createdAt: record.createdAt,
      nextCheckAt: record.nextCheckAt,
      checks: record.checks,
      failures: record.failures,
      needsSignIn: record.needsSignIn,
      checking: this.running.has(record.id),
      lastResult: record.lastResult,
    };
  }

  // -- Owner requests --------------------------------------------------------------------------

  async execute(access: TrackingOwnerAccess, raw: unknown): Promise<BotTrackingResult> {
    if (access.actor !== "owner" || !access.current()) fail("BOT_TRACKING_DENIED");
    const parsed = BotTrackingRequestSchema.safeParse(raw);
    if (!parsed.success) fail("BOT_TRACKING_INVALID");
    const request = parsed.data!;
    const assertOwner = () => {
      if (!access.current()) fail("BOT_TRACKING_DENIED");
    };
    switch (request.action) {
      case "list": {
        const state = await this.load();
        assertOwner();
        const rows = state.records
          .filter((row) => !request.botId || row.botId === request.botId)
          .map((row) => this.view(row));
        return { type: "list", trackings: rows };
      }
      case "create": {
        const created = await this.create(request.tracking, assertOwner);
        return { type: "tracking", tracking: created };
      }
      case "set_status": {
        const row = await this.mutate((records) => {
          const found = records.find((item) => item.id === request.id);
          if (!found) return fail("BOT_TRACKING_NOT_FOUND");
          found.revision += 1;
          found.status = request.status;
          if (request.status === "active") {
            // Resuming checks right away and forgets earlier failures. The Owner has
            // acted, so a sign-in stop is lifted too; the next check says if it still applies.
            found.nextCheckAt = this.now();
            found.failures = 0;
            found.needsSignIn = false;
          } else found.nextCheckAt = null;
          return this.view(found);
        });
        assertOwner();
        return { type: "tracking", tracking: row };
      }
      case "check": {
        await this.checkNow(request.id, assertOwner);
        const state = await this.load();
        const row = state.records.find((item) => item.id === request.id);
        if (!row) return fail("BOT_TRACKING_NOT_FOUND");
        assertOwner();
        return { type: "tracking", tracking: this.view(row) };
      }
      case "remove": {
        await this.mutate((records) => {
          const at = records.findIndex((item) => item.id === request.id);
          if (at < 0) return fail("BOT_TRACKING_NOT_FOUND");
          records.splice(at, 1);
          return undefined;
        });
        // A check in flight finds no record and drops its result.
        this.running.get(request.id)?.abort();
        return { type: "removed", id: request.id };
      }
      case "request_sign_in": {
        const state = await this.load();
        const row = state.records.find((item) => item.id === request.id);
        if (!row) return fail("BOT_TRACKING_NOT_FOUND");
        if (!(await this.ports.authorizeBot(row.botId))) fail("BOT_TRACKING_DENIED");
        assertOwner();
        const status = this.ports.requestSignIn
          ? await this.ports
              .requestSignIn(
                row.botId,
                row.url,
                { kind: "person", sourceId: row.id },
                `Sign in to keep tracking "${row.title}".`,
              )
              .catch(() => "unavailable" as const)
          : ("unavailable" as const);
        assertOwner();
        return { type: "sign_in", id: row.id, status };
      }
    }
  }

  private async create(input: BotTrackingInput, assertOwner: () => void): Promise<BotTracking> {
    const url = trackingUrl(input.url);
    if (!(await this.ports.authorizeBot(input.botId))) fail("BOT_TRACKING_DENIED");
    assertOwner();
    const record = await this.mutate((records) => {
      if (records.length >= BOT_TRACKING_MAX_TOTAL) fail("BOT_TRACKING_LIMIT");
      if (records.filter((row) => row.botId === input.botId).length >= BOT_TRACKING_MAX_PER_BOT)
        fail("BOT_TRACKING_LIMIT");
      const row: TrackingRecord = {
        id: this.newId(),
        botId: input.botId,
        title: input.title,
        url,
        condition: input.condition,
        intervalMinutes: input.intervalMinutes,
        // Off until the Owner turns it on.
        status: "paused",
        createdAt: this.now(),
        nextCheckAt: null,
        checks: 0,
        failures: 0,
        needsSignIn: false,
        signedInRead: false,
        lastResult: null,
        revision: 0,
        lastHash: null,
        matched: false,
        page: null,
        alertSequence: 0,
        notice: null,
        deliveredKey: null,
      };
      records.push(row);
      return this.view(row);
    });
    assertOwner();
    return record;
  }

  // -- checks ----------------------------------------------------------------------------------

  private async checkNow(id: string, assertOwner: () => void): Promise<void> {
    const state = await this.load();
    if (!state.records.some((row) => row.id === id)) fail("BOT_TRACKING_NOT_FOUND");
    if (this.running.has(id)) fail("BOT_TRACKING_BUSY");
    assertOwner();
    await this.runCheck(id, "person");
  }

  /**
   * One check. `person` is Check now: it works on a paused Tracking and never changes its status or
   * schedule. `schedule` is the timer.
   */
  async runCheck(id: string, kind: "person" | "schedule"): Promise<void> {
    if (this.disposed || this.running.has(id)) return;
    const controller = new AbortController();
    this.running.set(id, controller);
    try {
      const state = await this.load();
      const start = state.records.find((row) => row.id === id);
      if (!start) return;
      const signal = AbortSignal.any([
        controller.signal,
        AbortSignal.timeout(TRACKING_CHECK_TIMEOUT_MS),
      ]);
      // The audit row comes first. A host that cannot write it does not read the page.
      let runId: string | null = null;
      try {
        runId = await this.ports.audit.startRun({
          botId: start.botId,
          initiator: { kind, sourceId: start.id },
          action: "tracking.check",
        });
      } catch {
        runId = null;
      }
      let outcome: TrackedRead;
      if (runId === null)
        outcome = { kind: "error", code: "TRACKING_AUDIT_UNAVAILABLE", counts: true };
      else {
        try {
          if (!(await this.ports.authorizeBot(start.botId)))
            outcome = { kind: "error", code: "BOT_TRACKING_DENIED", counts: true };
          else {
            const read = await readTrackedPage(
              this.ports.access,
              { botId: start.botId, url: start.url, signedInRead: start.signedInRead },
              signal,
            );
            // The Bot may have lost its authority while the page was being read.
            outcome = (await this.ports.authorizeBot(start.botId))
              ? read
              : { kind: "error", code: "BOT_TRACKING_DENIED", counts: true };
          }
        } catch {
          outcome = { kind: "error", code: "BOT_RESEARCH_UNAVAILABLE", counts: true };
        }
      }
      const result = await this.commit(id, outcome);
      if (runId && result && (result.outcome === "failed" || result.outcome === "needs_sign_in"))
        await this.ports.audit
          .failRun(runId, result.code ?? "TRACKING_FAILED")
          .catch(() => undefined);
    } finally {
      this.running.delete(id);
    }
    await this.deliver(id);
  }

  /** Applies one outcome to the CURRENT record, so an Owner change during the read is kept. */
  private async commit(id: string, read: TrackedRead): Promise<BotTrackingCheckResult | null> {
    return this.mutate((records) => {
      const row = records.find((item) => item.id === id);
      // Removed during the check: nothing to record.
      if (!row) return null;
      const at = this.now();
      row.revision += 1;
      row.checks += 1;
      const next = () => (row.status === "active" ? at + row.intervalMinutes * 60_000 : null);
      let outcome: BotTrackingOutcome;
      let code: string | null = null;
      let summary = "";
      let notified = false;
      let truncated = false;
      let route: BotTrackingCheckResult["route"] = null;
      if (read.kind === "text") {
        const decision = decideCheck(
          row.condition,
          { lastHash: row.lastHash, matched: row.matched, page: row.page },
          read.page.text,
        );
        route = read.route;
        outcome = decision.outcome;
        summary = decision.summary;
        truncated = decision.truncated;
        row.lastHash = decision.memory.lastHash;
        row.matched = decision.memory.matched;
        row.page = decision.memory.page;
        row.failures = 0;
        row.needsSignIn = false;
        if (read.route !== "public") row.signedInRead = true;
        row.nextCheckAt = next();
        if (decision.shouldNotify) {
          row.alertSequence += 1;
          notified = true;
          row.notice = {
            key: `tracking:${row.id}:${row.alertSequence}`,
            text: noticeText(row, decision.summary),
          };
        }
      } else if (read.kind === "needs_sign_in") {
        outcome = "needs_sign_in";
        code = "TRACKING_NEEDS_SIGN_IN";
        route = read.route;
        summary = "";
        const first = !row.needsSignIn;
        row.needsSignIn = true;
        // The scheduled check stops here; Check now or Resume tries again after the Owner signs in.
        row.nextCheckAt = null;
        if (first) {
          row.alertSequence += 1;
          row.notice = {
            key: `signin:${row.id}:${row.alertSequence}`,
            text: `Tracking "${row.title}" needs you to sign in. Open the Bot's Tracking list to sign in; checks are stopped until then.`,
          };
        }
      } else {
        outcome = "failed";
        code = read.code.slice(0, 80);
        if (read.counts) row.failures += 1;
        row.nextCheckAt = next();
        if (
          read.counts &&
          row.failures >= TRACKING_PAUSE_AFTER_FAILURES &&
          row.status === "active"
        ) {
          row.status = "paused";
          row.nextCheckAt = null;
          row.alertSequence += 1;
          row.notice = {
            key: `paused:${row.id}:${row.alertSequence}`,
            text: `Tracking "${row.title}" was paused after ${TRACKING_PAUSE_AFTER_FAILURES} failed checks in a row (${code}). Resume it when the page can be read again.`,
          };
        }
      }
      row.lastResult = { at, outcome, route, code, summary, notified, truncated };
      return row.lastResult;
    });
  }

  /** Delivers a committed note once. A note that could not be delivered stays and is retried. */
  private async deliver(id: string): Promise<void> {
    const state = await this.load();
    const row = state.records.find((item) => item.id === id);
    if (!row?.notice || row.notice.key === row.deliveredKey) {
      if (row?.notice) await this.clearNotice(id, row.notice.key);
      return;
    }
    const { key, text } = row.notice;
    try {
      if (!(await this.ports.authorizeBot(row.botId))) return;
      await this.ports.notify(row.botId, text);
    } catch (error) {
      this.ports.log?.(
        { code: "TRACKING_NOTE_UNDELIVERED", err: error instanceof Error ? error.name : "error" },
        "A Tracking note could not be delivered and will be retried",
      );
      return;
    }
    await this.clearNotice(id, key, true);
  }

  private clearNotice(id: string, key: string, delivered = false): Promise<void> {
    return this.mutate((records) => {
      const row = records.find((item) => item.id === id);
      if (!row || row.notice?.key !== key) return;
      if (delivered) row.deliveredKey = key;
      row.notice = null;
    }).catch(() => undefined);
  }

  // -- timer -----------------------------------------------------------------------------------

  /** Delivers waiting notes, then runs each due Tracking in turn (one read at a time). */
  async tick(): Promise<void> {
    if (this.disposed || this.ticking) return;
    this.ticking = true;
    try {
      const state = await this.load();
      for (const row of state.records) if (row.notice) await this.deliver(row.id);
      const at = this.now();
      const due = state.records
        .filter(
          (row) =>
            row.status === "active" &&
            !row.needsSignIn &&
            row.nextCheckAt !== null &&
            row.nextCheckAt <= at,
        )
        .map((row) => row.id);
      for (const id of due) {
        if (this.disposed) break;
        // Re-read: the Owner may have paused or removed it while earlier checks ran.
        const current = (await this.load()).records.find((row) => row.id === id);
        if (current?.status !== "active" || current.needsSignIn) continue;
        if (await this.ports.held?.(current.botId)) continue;
        await this.runCheck(id, "schedule");
      }
    } catch (error) {
      this.ports.log?.(
        { code: "TRACKING_TICK_FAILED", err: error instanceof Error ? error.name : "error" },
        "A Tracking timer pass failed",
      );
    } finally {
      this.ticking = false;
    }
  }

  start(intervalMs = TRACKING_TICK_MS): () => void {
    if (this.timer) return () => this.dispose();
    this.timer = setInterval(() => void this.tick(), intervalMs);
    this.timer.unref?.();
    void this.tick();
    return () => this.dispose();
  }

  dispose(): void {
    this.disposed = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    for (const controller of this.running.values()) controller.abort();
  }
}

function noticeText(row: TrackingRecord, summary: string): string {
  let what = "changed";
  if (row.condition.kind === "contains") what = "now contains your text";
  if (row.condition.kind === "price") what = `now shows a price below ${row.condition.below}`;
  const head = `Tracking "${row.title}": the page ${what}.`;
  return boundedExcerpt(`${head} ${summary}`, 900);
}
