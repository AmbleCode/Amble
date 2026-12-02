import { randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import type {
  SongLiveRecordedStep,
  SongTeachDraft,
  SongTeachDraftSummary,
} from "@getpaseo/protocol/song-live-browser";
import { scrubStepValues } from "./redaction.js";

/**
 * Owner-only recorded lessons (ADR-0162 decisions 8 and 15). One file per draft, mode 0600, atomic write,
 * under `$PASEO_HOME/song/teach/drafts`. A draft is bound to one Owner principal and one Bot. It holds the
 * redacted steps only: no raw event, no page HTML, no cookie, no field value that was denied.
 *
 * Retention: 30 days from the last open. Listing or opening prunes an expired draft. Deleting a Bot
 * removes its drafts. A failed delete is reported, never silently ignored.
 */

export const DRAFT_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export type TeachDraftEndReason = SongTeachDraft["reason"];

export interface TeachDraftInput {
  botId: string;
  ownerId: string;
  steps: readonly SongLiveRecordedStep[];
  truncated: boolean;
  reason: TeachDraftEndReason;
}

interface StoredDraft extends SongTeachDraft {
  version: 1;
  ownerId: string;
}

export interface TeachDraftStore {
  save(input: TeachDraftInput): Promise<SongTeachDraftSummary>;
  list(ownerId: string, botId: string): Promise<SongTeachDraftSummary[]>;
  /** Opening refreshes the retention window. Null when absent, expired or owned by another principal. */
  get(ownerId: string, botId: string, draftId: string): Promise<SongTeachDraft | null>;
  delete(ownerId: string, botId: string, draftId: string): Promise<boolean>;
  deleteBot(botId: string): Promise<void>;
  allBotIds(): Promise<string[]>;
  sweep(): Promise<void>;
}

export class TeachDraftError extends Error {
  constructor(
    readonly code:
      | "SONG_TEACH_DRAFT_NOT_FOUND"
      | "SONG_TEACH_DELETE_FAILED"
      | "SONG_TEACH_STORAGE_UNAVAILABLE",
  ) {
    super(code);
    this.name = "TeachDraftError";
  }
}

function summary(draft: StoredDraft): SongTeachDraftSummary {
  return {
    id: draft.id,
    botId: draft.botId,
    createdAt: draft.createdAt,
    updatedAt: draft.updatedAt,
    expiresAt: draft.expiresAt,
    steps: draft.steps.length,
    title: draft.title,
    truncated: draft.truncated,
  };
}

function draftTitle(steps: readonly SongLiveRecordedStep[]): string {
  const first = steps.find((step) => step.kind === "navigate");
  const title = (first?.name || first?.url || "").replace(/\s+/g, " ").trim();
  return (title || "Recorded lesson").slice(0, 80);
}

function parse(raw: string): StoredDraft | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (record.version !== 1) return null;
  if (typeof record.id !== "string" || typeof record.botId !== "string") return null;
  if (typeof record.ownerId !== "string") return null;
  if (!Array.isArray(record.steps)) return null;
  if (typeof record.createdAt !== "number" || typeof record.expiresAt !== "number") return null;
  return record as unknown as StoredDraft;
}

/**
 * ADR-0162 owner decision 2026-11-25: an ordinary typed or chosen value is never written to a
 * draft. An older draft that still has one is rewritten on read: the value becomes `entered: true`,
 * and any echo in a title, name, hint, URL or selector is removed. Only in-memory values are used
 * to find the echoes; they are not returned or written.
 */
function normalizeDraft(draft: StoredDraft): { draft: StoredDraft; changed: boolean } {
  const values: string[] = [];
  let changed = false;
  const steps = draft.steps.map((step) => {
    if ((step.kind === "type" || step.kind === "select") && step.value !== undefined) {
      const entered = step.value.length > 0;
      if (entered) values.push(step.value);
      const { value: _value, ...rest } = step;
      changed = true;
      return entered ? { ...rest, entered: true } : rest;
    }
    return step;
  });
  const scrubbed = steps.map((step) => {
    const next = scrubStepValues(step, values);
    if (JSON.stringify(next) !== JSON.stringify(step)) changed = true;
    return next;
  });
  let title = draft.title;
  for (const value of values) {
    if (value.length >= 3 && title.includes(value)) {
      title = "Recorded lesson";
      changed = true;
      break;
    }
  }
  return { draft: { ...draft, title, steps: scrubbed }, changed };
}

export class FileTeachDraftStore implements TeachDraftStore {
  private readonly dir: string;

  constructor(
    paseoHome: string,
    private readonly now: () => number = Date.now,
  ) {
    this.dir = path.join(paseoHome, "song", "teach", "drafts");
  }

  async save(input: TeachDraftInput): Promise<SongTeachDraftSummary> {
    const at = this.now();
    const draft: StoredDraft = {
      version: 1,
      id: randomBytes(12).toString("hex"),
      botId: input.botId,
      ownerId: input.ownerId,
      createdAt: at,
      updatedAt: at,
      expiresAt: at + DRAFT_RETENTION_MS,
      title: draftTitle(input.steps),
      truncated: input.truncated,
      reason: input.reason,
      steps: input.steps.map((step) => ({ ...step })),
    };
    // Defensive: a caller that still carries a typed or chosen value must not write it.
    const normalized = normalizeDraft(draft).draft;
    await this.write(normalized);
    return summary(normalized);
  }

  async list(ownerId: string, botId: string): Promise<SongTeachDraftSummary[]> {
    const drafts = await this.readAll();
    const at = this.now();
    const kept: SongTeachDraftSummary[] = [];
    for (const draft of drafts) {
      if (draft.ownerId !== ownerId || draft.botId !== botId) continue;
      if (draft.expiresAt <= at) {
        await this.remove(draft.id).catch(() => undefined);
        continue;
      }
      kept.push(summary(draft));
    }
    return kept.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async get(ownerId: string, botId: string, draftId: string): Promise<SongTeachDraft | null> {
    const draft = await this.read(draftId);
    if (!draft || draft.ownerId !== ownerId || draft.botId !== botId) return null;
    const at = this.now();
    if (draft.expiresAt <= at) {
      await this.remove(draftId).catch(() => undefined);
      return null;
    }
    // "30 days without being opened": opening refreshes the window. The step list itself is unchanged.
    draft.updatedAt = at;
    draft.expiresAt = at + DRAFT_RETENTION_MS;
    await this.write(draft);
    return {
      id: draft.id,
      botId: draft.botId,
      createdAt: draft.createdAt,
      updatedAt: draft.updatedAt,
      expiresAt: draft.expiresAt,
      title: draft.title,
      truncated: draft.truncated,
      reason: draft.reason,
      steps: draft.steps,
    };
  }

  async delete(ownerId: string, botId: string, draftId: string): Promise<boolean> {
    const draft = await this.read(draftId);
    if (!draft || draft.ownerId !== ownerId || draft.botId !== botId) return false;
    await this.remove(draftId);
    return true;
  }

  async deleteBot(botId: string): Promise<void> {
    for (const draft of await this.readAll())
      if (draft.botId === botId) await this.remove(draft.id).catch(() => undefined);
  }

  async allBotIds(): Promise<string[]> {
    return Array.from(new Set((await this.readAll()).map((draft) => draft.botId)));
  }

  async sweep(): Promise<void> {
    const at = this.now();
    for (const draft of await this.readAll())
      if (draft.expiresAt <= at) await this.remove(draft.id).catch(() => undefined);
  }

  private file(id: string): string {
    if (!/^[a-f0-9]{16,64}$/.test(id)) throw new TeachDraftError("SONG_TEACH_DRAFT_NOT_FOUND");
    return path.join(this.dir, `${id}.json`);
  }

  private async write(draft: StoredDraft): Promise<void> {
    await fs.mkdir(this.dir, { recursive: true, mode: 0o700 });
    const file = this.file(draft.id);
    const temp = `${file}.tmp`;
    await fs.writeFile(temp, JSON.stringify(draft), { mode: 0o600 });
    await fs.rename(temp, file);
  }

  private async read(id: string): Promise<StoredDraft | null> {
    let file: string;
    try {
      file = this.file(id);
    } catch {
      return null;
    }
    try {
      const parsed = parse(await fs.readFile(file, "utf8"));
      if (!parsed) return null;
      const normalized = normalizeDraft(parsed);
      if (normalized.changed) await this.write(normalized.draft);
      return normalized.draft;
    } catch {
      return null;
    }
  }

  private async remove(id: string): Promise<void> {
    try {
      await fs.unlink(this.file(id));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      throw new TeachDraftError("SONG_TEACH_DELETE_FAILED");
    }
  }

  private async readAll(): Promise<StoredDraft[]> {
    let entries: string[];
    try {
      entries = await fs.readdir(this.dir);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw new TeachDraftError("SONG_TEACH_STORAGE_UNAVAILABLE");
    }
    const drafts: StoredDraft[] = [];
    for (const entry of entries) {
      if (!entry.endsWith(".json")) continue;
      try {
        const parsed = parse(await fs.readFile(path.join(this.dir, entry), "utf8"));
        if (!parsed) continue;
        const normalized = normalizeDraft(parsed);
        if (normalized.changed) await this.write(normalized.draft);
        drafts.push(normalized.draft);
      } catch {
        // A malformed file is not a draft; leave it for an operator, never reset the directory.
      }
    }
    return drafts;
  }
}
