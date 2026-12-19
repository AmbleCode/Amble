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
  | { status: "not_ready"; reason: string }
  | { status: "stale_evidence"; reason: string }
  | { status: "failed"; reason: string };

export interface ProactiveNudgePorts {
  home: string;
  /** Shows the nudge in the agent's chat as a host notification (never an agent message). */
  appendNotification(agentId: string, title: string, body: string): Promise<void>;
  quietHours?: () => QuietHours | null;
  now?: () => Date;
  maxEvidenceAgeMs?: number;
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
  if (existing.state === "dismissed") return { status: "dismissed", matterId };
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

  private holdUntil(urgent: boolean | undefined, now: Date): string | null {
    const quiet = urgent ? null : (this.ports.quietHours?.() ?? null);
    return quiet && isQuietHoursAt(quiet, now) ? endOfQuietHours(quiet, now).toISOString() : null;
  }

  /** One prepared check. Delivers at most one visible notification and records the matter. */
  async consider(input: NudgeInput): Promise<NudgeOutcome> {
    await this.loaded;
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
    const handled = alreadyHandled(existing, fingerprint);
    if (handled) return handled;
    const heldUntil = this.holdUntil(input.urgent, now);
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
      heldUntil: heldUntil ?? undefined,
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

  private async deliver(record: ProactiveMatter, now: Date): Promise<NudgeOutcome> {
    try {
      await this.ports.appendNotification(
        record.agentId,
        record.title,
        `${record.evidenceSummary}\nPrepared: ${record.preparation}`,
      );
    } catch {
      return { status: "failed", reason: "the chat could not show the nudge" };
    }
    this.upsert({
      ...record,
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
    await this.loaded;
    let changed = false;
    for (const matter of this.matters) {
      if (matter.agentId !== agentId || matter.state !== "open" || !matter.lastNudgedAt) continue;
      matter.state = "answered";
      matter.updatedAt = this.now().toISOString();
      changed = true;
    }
    if (changed) await this.save();
  }

  async list(agentId?: string): Promise<ProactiveMatter[]> {
    await this.loaded;
    return this.matters
      .filter((matter) => agentId === undefined || matter.agentId === agentId)
      .map((matter) => structuredClone(matter));
  }

  async dismiss(agentId: string, matterId: string): Promise<boolean> {
    await this.loaded;
    const matter = this.matters.find((entry) => entry.id === matterId && entry.agentId === agentId);
    if (!matter) return false;
    matter.state = "dismissed";
    matter.updatedAt = this.now().toISOString();
    await this.save();
    return true;
  }

  private upsert(record: ProactiveMatter): void {
    const index = this.matters.findIndex((matter) => matter.id === record.id);
    if (index >= 0) this.matters[index] = record;
    else this.matters.push(record);
  }
}
