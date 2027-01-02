/**
 * "Don't bring this up again" (mute a topic for 14 days, matched by any shared key, lifted only by
 * time) is adapted from core/ruby/cooldown.py in AtlasOmnia/ruby-for-hermes at 4c9c5d9,
 * Copyright (c) 2026 Ruby for Hermes contributors, MIT (legal/licenses/ruby-for-hermes-MIT.txt).
 */
/*
 * Reactions to a nudge, slowing down after ignored ones and waiting while the person is chatting
 * are adapted from afterthought_core/gate.py in MrNutellaKeks/hermes-afterthought at 1d5e198,
 * Copyright (c) 2026 MrNutellaKeks, MIT (legal/licenses/hermes-afterthought-MIT.txt).
 */
/**
 * Proactive nudges, adapted from n8n-io/nod (Apache-2.0): an agent may only nudge about one
 * concrete open matter, after preparing it, when its evidence is fresh, after quiet hours, and
 * never twice without a reply. A matter is one persistent record per agent and title.
 */
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { isQuietHoursAt, type QuietHours } from "@getpaseo/protocol/notification-preferences";
import { writePrivateFileAtomic } from "../../../server/private-files.js";

export const MAX_EVIDENCE_AGE_MS = 15 * 60_000;
const MAX_MATTERS = 400;
const MAX_TITLE = 160;
/** How long "Don't bring this up again" holds. */
export const MUTE_MS = 14 * 24 * 60 * 60_000;
/** Short, so a computer that slept or changed its clock still sends soon after quiet hours. */
const HELD_CHECK_MS = 60_000;
/** The person is chatting while their last message is younger than this. */
export const CHATTING_MS = 10 * 60_000;
/** Chatting never holds a message longer than this. */
export const MAX_CHAT_HOLD_MS = 3 * 60 * 60_000;
/** A nudge nobody answered for this long counts as ignored. */
export const IGNORED_AFTER_MS = 24 * 60 * 60_000;
/** This many ignored in a row slow a chat's background looks down. */
export const IGNORED_IN_A_ROW = 5;
const SHOWN_REACTIONS = 10;

/** What the person can be recorded as saying about a nudge. */
export const NUDGE_REACTIONS = ["used", "known", "outdated", "no"] as const;
export type NudgeReaction = (typeof NUDGE_REACTIONS)[number];
export interface ReactedNudge {
  title: string;
  reaction: NudgeReaction | "ignored" | "answered";
}

const MatterSchema = z.object({
  id: z.string().uuid(),
  key: z.string(),
  agentId: z.string(),
  title: z.string(),
  evidenceKey: z.string(),
  evidenceSummary: z.string(),
  preparation: z.string(),
  fingerprint: z.string(),
  state: z.enum(["open", "answered", "dismissed"]),
  lastNudgedAt: z.string().datetime().optional(),
  lastNudgedFingerprint: z.string().optional(),
  heldUntil: z.string().datetime().optional(),
  /** What the second check last held back, so the same nudge is not checked again. */
  withheldFingerprint: z.string().optional(),
  /** Since when chatting has held it. */
  chatHeldSince: z.string().datetime().optional(),
  /** What happened to the latest shown nudge. */
  reaction: z.enum([...NUDGE_REACTIONS, "ignored"]).optional(),
  /** Set by the person. Until then this matter's title and evidence key stay quiet. */
  mutedUntil: z.string().datetime().optional(),
  /** Absent on matters held before the host sent them itself; those stay unsent. */
  sendWhenDue: z.boolean().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type ProactiveMatter = z.infer<typeof MatterSchema>;
const FileSchema = z.object({ matters: z.array(MatterSchema).max(MAX_MATTERS) });

export type NudgeOutcome =
  | { status: "delivered"; matterId: string }
  | { status: "held"; matterId: string; until: string }
  | { status: "awaiting_person"; matterId: string }
  | { status: "unchanged"; matterId: string }
  | { status: "dismissed"; matterId: string }
  | { status: "withheld"; matterId: string; reason: string }
  | { status: "not_ready"; reason: string }
  | { status: "stale_evidence"; reason: string }
  | { status: "failed"; reason: string };

/** The Owner's second check of a nudge before it is shown; see `bots/auto-review`. */
export type NudgeCheck = (nudge: {
  agentId: string;
  message: string;
  at: number;
}) => Promise<{ status: "pass" } | { status: "held"; reason: string } | { status: "unchecked" }>;

export interface ProactiveNudgePorts {
  home: string;
  /** Shows the nudge in the agent's chat as a host notification (never an agent message). */
  appendNotification(agentId: string, title: string, body: string, nudgeId: string): Promise<void>;
  /** Shows the mute row under something a background look said. */
  appendLookRow?(agentId: string, nudgeId: string): Promise<void>;
  quietHours?: () => QuietHours | null;
  now?: () => Date;
  maxEvidenceAgeMs?: number;
  /** True once the chat is archived or deleted, so its held nudge is dropped, not retried. */
  chatGone?(agentId: string): Promise<boolean>;
  warn?(error: unknown, message: string): void;
  heldCheckMs?: number;
}

/** What happened to a shown nudge, or null while it is too early to say. */
function reactionTo(matter: ProactiveMatter, now: number): ReactedNudge["reaction"] | null {
  if (matter.reaction) return matter.reaction;
  if (matter.state === "answered") return "answered";
  const age = now - Date.parse(matter.lastNudgedAt!);
  return matter.state === "open" && age > IGNORED_AFTER_MS ? "ignored" : null;
}

function fingerprintOf(evidenceKey: string, evidenceSummary: string, preparation: string): string {
  return createHash("sha256")
    .update(`${evidenceKey}\u0000${evidenceSummary}\u0000${preparation}`)
    .digest("hex");
}

function endOfQuietHours(range: QuietHours, now: Date): Date {
  const [hours, minutes] = range.end.split(":").map(Number);
  const end = new Date(now);
  end.setSeconds(0, 0);
  end.setHours(hours!, minutes!, 0, 0);
  if (end <= now) end.setDate(end.getDate() + 1);
  return end;
}

export interface NudgeInput {
  agentId: string;
  title: string;
  evidenceKey: string;
  evidenceSummary: string;
  preparation: string;
  observedAt: string;
  urgent?: boolean;
}

/** Why an earlier record of this matter means nothing more should be shown. */
function alreadyHandled(
  existing: ProactiveMatter | undefined,
  fingerprint: string,
): NudgeOutcome | null {
  if (!existing) return null;
  const matterId = existing.id;
  // A timed mute is judged by topicMuted; once over, the matter starts fresh.
  if (existing.state === "dismissed") {
    return existing.mutedUntil ? null : { status: "dismissed", matterId };
  }
  if (existing.withheldFingerprint === fingerprint) {
    return { status: "withheld", matterId, reason: "already shown to the person as held" };
  }
  if (existing.state === "answered" && existing.lastNudgedFingerprint === fingerprint) {
    return { status: "unchanged", matterId };
  }
  if (existing.state === "open" && existing.lastNudgedAt) {
    return { status: "awaiting_person", matterId };
  }
  return null;
}

export class ProactiveNudges {
  private readonly directory: string;
  private readonly file: string;
  private matters: ProactiveMatter[] = [];

  private readonly loaded: Promise<void>;
  private writes: Promise<unknown> = Promise.resolve();
  /** Checks and held sends take turns, so one matter is never shown twice. */
  private turns: Promise<unknown> = Promise.resolve();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private sending = false;
  /** In memory only: after a restart nobody counts as chatting until they write. */
  private personSpokeAt = Number.NEGATIVE_INFINITY;

  private check: NudgeCheck | null = null;

  /** Set once the Bots side that owns the check is up; before that nothing is checked. */
  setCheck(check: NudgeCheck): void {
    this.check = check;
  }

  constructor(private readonly ports: ProactiveNudgePorts) {
    this.directory = path.join(ports.home, "proactive-nudges");
    this.file = path.join(this.directory, "matters.json");
    this.loaded = this.load();
  }

  private async load(): Promise<void> {
    try {
      const parsed = FileSchema.parse(JSON.parse(await readFile(this.file, "utf8")));
      this.matters = parsed.matters;
    } catch {
      // Missing or damaged: keep the in-memory view; a later save replaces the file.
    }
  }

  /** Writes queue, and each takes the matters as they are when its turn comes. */
  private save(): Promise<void> {
    const write = () =>
      writePrivateFileAtomic(
        this.file,
        JSON.stringify({ matters: this.matters.slice(-MAX_MATTERS) }),
        { ownerOnlyAcl: true },
      );
    const next = this.writes.then(write, write);
    this.writes = next;
    return next;
  }

  private now(): Date {
    return this.ports.now?.() ?? new Date();
  }

  private isFresh(observedAt: string, now: Date): boolean {
    const observed = Date.parse(observedAt);
    const maxAge = this.ports.maxEvidenceAgeMs ?? MAX_EVIDENCE_AGE_MS;
    return (
      Number.isFinite(observed) &&
      now.getTime() - observed <= maxAge &&
      observed - now.getTime() <= 60_000
    );
  }

  /** True while the person is writing in any chat. */
  personChatting(): boolean {
    return this.now().getTime() - this.personSpokeAt < CHATTING_MS;
  }

  /** When an unprompted message may be shown, if not now. Urgent ones are never held. */
  private holdFor(
    urgent: boolean | undefined,
    now: Date,
    chatHeldSince?: string,
  ): { heldUntil: string; chatHeldSince?: string } | null {
    if (urgent) return null;
    const quiet = this.ports.quietHours?.() ?? null;
    if (quiet && isQuietHoursAt(quiet, now)) {
      return { heldUntil: endOfQuietHours(quiet, now).toISOString() };
    }
    if (!this.personChatting()) return null;
    const since = chatHeldSince ?? now.toISOString();
    const latest = Date.parse(since) + MAX_CHAT_HOLD_MS;
    if (now.getTime() >= latest) return null;
    const until = Math.min(this.personSpokeAt + CHATTING_MS, latest);
    return { heldUntil: new Date(until).toISOString(), chatHeldSince: since };
  }

  /** Sends held nudges once they may be shown, including ones saved before a restart. */
  async start(): Promise<void> {
    await this.loaded;
    this.sending = true;
    await this.sendDue();
  }

  /** Waits for a send in progress to be saved, so a restart does not show it again. */
  async stop(): Promise<void> {
    this.sending = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    await this.turns.catch(() => undefined);
  }

  private exclusive<T>(work: () => Promise<T>): Promise<T> {
    const next = this.turns.then(work, work);
    this.turns = next;
    return next;
  }

  private pendingHeld(): ProactiveMatter[] {
    return this.matters.filter(
      (matter) => matter.state === "open" && matter.heldUntil && matter.sendWhenDue,
    );
  }

  private arm(): void {
    if (!this.sending || this.timer || this.pendingHeld().length === 0) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.sendDue().catch((error: unknown) =>
        this.ports.warn?.(error, "Could not send held nudges"),
      );
    }, this.ports.heldCheckMs ?? HELD_CHECK_MS);
    this.timer.unref?.();
  }

  /** Shows every held nudge that is due. A chat that cannot show it yet is tried again later. */
  async sendDue(): Promise<void> {
    await this.exclusive(async () => {
      for (const matter of this.pendingHeld()) {
        const now = this.now();
        if (Date.parse(matter.heldUntil!) > now.getTime()) continue;
        // Quiet hours may have moved since it was held, or the person may be chatting now.
        const hold = this.holdFor(false, now, matter.chatHeldSince);
        if (hold) {
          this.upsert({ ...matter, ...hold });
          await this.save();
          continue;
        }
        const checked = new Date(matter.updatedAt).toLocaleString();
        const outcome = await this.deliver(
          matter,
          now,
          `Held ${matter.chatHeldSince ? "while you were chatting" : "during quiet hours"}; last checked ${checked}.`,
        );
        if (outcome.status === "failed" && (await this.ports.chatGone?.(matter.agentId))) {
          this.upsert({ ...matter, state: "dismissed", updatedAt: now.toISOString() });
          await this.save();
        }
      }
    });
    this.arm();
  }

  /** One prepared check. Delivers at most one visible notification and records the matter. */
  async consider(input: NudgeInput): Promise<NudgeOutcome> {
    await this.loaded;
    const outcome = await this.exclusive(() => this.considerNow(input));
    this.arm();
    return outcome;
  }

  private async considerNow(input: NudgeInput): Promise<NudgeOutcome> {
    const title = input.title.trim().slice(0, MAX_TITLE);
    const evidenceKey = input.evidenceKey.trim();
    const evidenceSummary = input.evidenceSummary.trim();
    const preparation = input.preparation.trim();
    if (!title || !evidenceKey || !evidenceSummary || !preparation) {
      return {
        status: "not_ready",
        reason: "title, evidenceKey, evidenceSummary and preparation are all required",
      };
    }
    const now = this.now();
    if (!this.isFresh(input.observedAt, now)) {
      return {
        status: "stale_evidence",
        reason: "check the current state again and pass its fresh observation time",
      };
    }
    const key = `${input.agentId}\u0000${title.toLowerCase()}`;
    const existing = this.matters.find((matter) => matter.key === key);
    const fingerprint = fingerprintOf(evidenceKey, evidenceSummary, preparation);
    const muted = this.topicMuted(input.agentId, title, evidenceKey, now);
    if (muted) return { status: "dismissed", matterId: muted.id };
    const handled = alreadyHandled(existing, fingerprint);
    if (handled) return handled;
    const hold = this.holdFor(input.urgent, now, existing?.chatHeldSince);
    const heldUntil = hold?.heldUntil;
    // The schema drops an unset heldUntil; earlier "last shown" fields carry over.
    const record: ProactiveMatter = MatterSchema.parse({
      ...existing,
      id: existing?.id ?? randomUUID(),
      key,
      agentId: input.agentId,
      title,
      evidenceKey,
      evidenceSummary,
      preparation,
      fingerprint,
      state: "open",
      mutedUntil: undefined,
      heldUntil,
      chatHeldSince: hold?.chatHeldSince,
      sendWhenDue: heldUntil ? true : undefined,
      // A held nudge has not been shown, so a reply cannot answer it.
      lastNudgedAt: heldUntil ? undefined : existing?.lastNudgedAt,
      createdAt: existing?.createdAt ?? now.toISOString(),
      updatedAt: now.toISOString(),
    });
    if (heldUntil) {
      this.upsert(record);
      await this.save();
      return { status: "held", matterId: record.id, until: heldUntil };
    }
    return this.deliver(record, now);
  }

  private async deliver(record: ProactiveMatter, now: Date, note?: string): Promise<NudgeOutcome> {
    const verdict = (await this.check?.({
      agentId: record.agentId,
      message: `${record.title}\n${record.evidenceSummary}\nPrepared: ${record.preparation}`,
      // When the Bot wrote it, which for a held nudge is earlier than now.
      at: Date.parse(record.updatedAt),
    }).catch(() => ({ status: "unchecked" as const }))) ?? { status: "pass" as const };
    const body = [
      verdict.status === "held" ? `Held by the second model: ${verdict.reason}` : null,
      record.evidenceSummary,
      `Prepared: ${record.preparation}`,
      note,
      verdict.status === "unchecked" ? "Not checked by the second model." : null,
    ]
      .filter(Boolean)
      .join("\n");
    try {
      await this.ports.appendNotification(record.agentId, record.title, body, record.id);
    } catch {
      return { status: "failed", reason: "the chat could not show the nudge" };
    }
    if (verdict.status === "held") {
      // Shown as held, so it is not a nudge waiting for an answer.
      this.upsert({
        ...record,
        state: "answered",
        heldUntil: undefined,
        chatHeldSince: undefined,
        sendWhenDue: undefined,
        withheldFingerprint: record.fingerprint,
        updatedAt: now.toISOString(),
      });
      await this.save();
      return { status: "withheld", matterId: record.id, reason: verdict.reason };
    }
    this.upsert({
      ...record,
      heldUntil: undefined,
      chatHeldSince: undefined,
      reaction: undefined,
      sendWhenDue: undefined,
      withheldFingerprint: undefined,
      lastNudgedAt: now.toISOString(),
      lastNudgedFingerprint: record.fingerprint,
      updatedAt: now.toISOString(),
    });
    await this.save();
    return { status: "delivered", matterId: record.id };
  }

  /** Any real message from the person answers nudges that were actually shown to them. */
  async personSpoke(agentId: string, text: string): Promise<void> {
    if (!text.trim()) return;
    this.personSpokeAt = this.now().getTime();
    await this.loaded;
    let changed = false;
    for (const matter of this.matters) {
      if (matter.agentId !== agentId || matter.state !== "open" || !matter.lastNudgedAt) continue;
      // Answering days later is not a reaction; a recorded one still replaces this.
      if (this.now().getTime() - Date.parse(matter.lastNudgedAt) > IGNORED_AFTER_MS) {
        matter.reaction ??= "ignored";
      }
      matter.state = "answered";
      matter.updatedAt = this.now().toISOString();
      changed = true;
    }
    if (changed) await this.save();
  }

  /**
   * Records the person's reaction to a shown nudge of this chat: the one with this title, or the
   * latest. False when there is none.
   */
  async react(agentId: string, reaction: NudgeReaction, title?: string): Promise<boolean> {
    await this.loaded;
    return this.exclusive(async () => {
      const wanted = title?.trim().toLowerCase();
      const matter = this.shown(agentId).find(
        (entry) => !wanted || entry.title.toLowerCase() === wanted,
      );
      if (!matter) return false;
      this.upsert({
        ...matter,
        reaction,
        state: matter.state === "open" ? "answered" : matter.state,
        updatedAt: this.now().toISOString(),
      });
      await this.save();
      return true;
    });
  }

  /** What happened to this chat's recent nudges, newest first. */
  async reactions(agentId: string): Promise<ReactedNudge[]> {
    await this.loaded;
    const now = this.now().getTime();
    return this.shown(agentId)
      .flatMap((matter) => {
        const reaction = reactionTo(matter, now);
        return reaction ? [{ title: matter.title, reaction }] : [];
      })
      .slice(0, SHOWN_REACTIONS);
  }

  /** True after several ignored in a row; any other reaction ends it. */
  async ignoring(agentId: string): Promise<boolean> {
    const recent = (await this.reactions(agentId)).slice(0, IGNORED_IN_A_ROW);
    return (
      recent.length === IGNORED_IN_A_ROW && recent.every((entry) => entry.reaction === "ignored")
    );
  }

  /** Matters that were shown in this chat, latest first. */
  private shown(agentId: string): ProactiveMatter[] {
    return this.matters
      .filter((matter) => matter.agentId === agentId && matter.lastNudgedAt)
      .toSorted((a, b) => Date.parse(b.lastNudgedAt!) - Date.parse(a.lastNudgedAt!));
  }

  async list(agentId?: string): Promise<ProactiveMatter[]> {
    await this.loaded;
    return this.matters
      .filter((matter) => agentId === undefined || matter.agentId === agentId)
      .map((matter) => structuredClone(matter));
  }

  /** The person's "Don't bring this up again". Only time lifts it. */
  async dismiss(agentId: string, matterId: string): Promise<boolean> {
    await this.loaded;
    return this.exclusive(async () => {
      const matter = this.matters.find(
        (entry) => entry.id === matterId && entry.agentId === agentId,
      );
      if (!matter) return false;
      const now = this.now();
      this.upsert({
        ...matter,
        state: "dismissed",
        reaction: "no",
        heldUntil: undefined,
        sendWhenDue: undefined,
        mutedUntil: new Date(now.getTime() + MUTE_MS).toISOString(),
        updatedAt: now.toISOString(),
      });
      await this.save();
      return true;
    });
  }

  /** Titles this chat's person asked not to hear about, while the mute lasts. */
  async mutedTitles(agentId: string): Promise<string[]> {
    await this.loaded;
    const now = this.now().getTime();
    return this.matters
      .filter((matter) => matter.agentId === agentId && Date.parse(matter.mutedUntil ?? "") > now)
      .map((matter) => matter.title);
  }

  /**
   * Records what a background look said as a matter of its own, so the person can mute it the same
   * way as a nudge. The words are already in the chat; only the mute row is added.
   */
  async noteLook(agentId: string, said: string, sourceId: string): Promise<void> {
    await this.loaded;
    const title = said.trim().split("\n")[0]!.slice(0, MAX_TITLE).trim();
    if (!title || !this.ports.appendLookRow) return;
    await this.exclusive(async () => {
      const now = this.now();
      const key = `${agentId}\u0000${title.toLowerCase()}`;
      const existing = this.matters.find((matter) => matter.key === key);
      if (this.topicMuted(agentId, title, sourceId, now)) return;
      const record = MatterSchema.parse({
        id: existing?.id ?? randomUUID(),
        key,
        agentId,
        title,
        evidenceKey: sourceId,
        evidenceSummary: title,
        preparation: "",
        fingerprint: fingerprintOf(sourceId, title, ""),
        state: "open",
        lastNudgedAt: now.toISOString(),
        reaction: undefined,
        createdAt: existing?.createdAt ?? now.toISOString(),
        updatedAt: now.toISOString(),
      });
      this.upsert(record);
      await this.save();
      await this.ports.appendLookRow!(agentId, record.id);
    });
  }

  private topicMuted(
    agentId: string,
    title: string,
    evidenceKey: string,
    now: Date,
  ): ProactiveMatter | undefined {
    const wanted = title.toLowerCase();
    return this.matters.find(
      (matter) =>
        matter.agentId === agentId &&
        Date.parse(matter.mutedUntil ?? "") > now.getTime() &&
        (matter.title.toLowerCase() === wanted || matter.evidenceKey === evidenceKey),
    );
  }

  private upsert(record: ProactiveMatter): void {
    const index = this.matters.findIndex((matter) => matter.id === record.id);
    if (index >= 0) this.matters[index] = record;
    else this.matters.push(record);
  }
}
