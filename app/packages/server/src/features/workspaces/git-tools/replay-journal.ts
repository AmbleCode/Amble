import path from "node:path";
import { lstat, mkdir, realpath, chmod, access } from "node:fs/promises";
import { constants } from "node:fs";
import { createHash } from "node:crypto";
import { z } from "zod";
import { writeJsonFileAtomic } from "../../../server/atomic-file.js";
import { readBoundedExplorerFile } from "../../../server/file-explorer/service.js";
import { ReplayEditorDataSchema } from "./replay-editor-data.js";
import type { ValidatedReplayPlan } from "./replay-plans.js";

export interface ReplayRepositoryIdentity {
  workspaceId: string;
  cwd: string;
  gitDir: string;
  common: string;
}
const Oid = z.string().regex(/^[a-f0-9]{40,64}$/);
const Plan = z
  .object({
    workspaceId: z.string(),
    planId: z.string(),
    revision: z.string(),
    previewId: z.string(),
    branch: z.string(),
    originalHead: Oid,
    upstreamOid: Oid,
    ontoOid: Oid,
    steps: ReplayEditorDataSchema.shape.steps,
    droppedCount: z.number().int().nonnegative(),
    survivingCount: z.number().int().nonnegative(),
  })
  .strict();
const Record = z
  .object({
    plan: Plan,
    savedAtMs: z.number(),
    phase: z.enum([
      "planned",
      "ref-intent",
      "ref-created",
      "rewrite-intent",
      "applying",
      "conflicts",
      "edit",
      "empty",
      "awaiting-continue",
      "completed",
      "aborted",
      "interrupted",
      "external-change",
      "unknown-result",
    ]),
    operationId: z.string().optional(),
    recovery: z.object({ name: z.string(), oid: Oid }).optional(),
    observedHead: Oid.nullable().optional(),
    currentOid: Oid.optional(),
    expectedTree: Oid.optional(),
    expectedIndexDigest: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    sequencerDigest: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    doneCount: z.number().int().positive().max(200).optional(),
    lastAction: z.string().optional(),
    emptyFacts: z.record(z.string(), z.boolean()),
  })
  .strict();
const Envelope = z
  .object({
    version: z.literal(1),
    binding: z.string(),
    sequence: z.number().int().nonnegative(),
    records: z.array(Record).max(32),
    contentDigest: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();
export type ReplayJournalRecord = z.infer<typeof Record>;
export type ReplayJournalEnvelope = z.infer<typeof Envelope>;
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, canonical(item)]),
    );
  return value;
}
const digest = (value: unknown) =>
  createHash("sha256")
    .update(JSON.stringify(canonical(value)))
    .digest("hex");
function fail(code: string): never {
  throw new Error(`GIT_TOOLS_${code}`);
}

/** Feature state using the existing atomic writer, not a repository registry.
 * Atomic rename qualifies process restart, not power-loss/fsync durability. */
export class ReplayJournal {
  constructor(
    private readonly home: string,
    private readonly writeAtomic = writeJsonFileAtomic,
  ) {}
  binding(identity: ReplayRepositoryIdentity): string {
    return digest([identity.workspaceId, identity.cwd, identity.gitDir, identity.common]);
  }
  private async root(create: boolean): Promise<string | null> {
    const home = await realpath(this.home);
    const homeStats = await lstat(this.home);
    if (!homeStats.isDirectory() || homeStats.isSymbolicLink()) fail("JOURNAL_DENIED");
    const root = path.join(home, "git-tools-replay");
    try {
      if (create) await mkdir(root, { mode: 0o700 });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    try {
      const stats = await lstat(root);
      if (
        !stats.isDirectory() ||
        stats.isSymbolicLink() ||
        (await realpath(root)) !== root ||
        path.dirname(root) !== home
      )
        fail("JOURNAL_DENIED");
      if (process.platform !== "win32" && (stats.mode & 0o077) !== 0) fail("JOURNAL_DENIED");
    } catch (error) {
      if (!create && (error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
    return root;
  }
  private async location(
    identity: ReplayRepositoryIdentity,
    create: boolean,
  ): Promise<{ root: string; name: string } | null> {
    const root = await this.root(create);
    return root ? { root, name: this.binding(identity) + ".json" } : null;
  }
  /** Read-only prerequisite; connecting never creates a namespace or plan. */
  async assertStorage(): Promise<void> {
    const root = await this.root(false);
    await access(root ?? (await realpath(this.home)), constants.W_OK | constants.X_OK);
  }
  async load(identity: ReplayRepositoryIdentity): Promise<ReplayJournalEnvelope> {
    const content = {
      version: 1 as const,
      binding: this.binding(identity),
      sequence: 0,
      records: [],
    };
    const empty: ReplayJournalEnvelope = { ...content, contentDigest: digest(content) };
    const location = await this.location(identity, false);
    if (!location) return empty;
    try {
      const file = path.join(location.root, location.name);
      const stats = await lstat(file);
      if (
        !stats.isFile() ||
        stats.isSymbolicLink() ||
        stats.nlink !== 1 ||
        (process.platform !== "win32" && (stats.mode & 0o077) !== 0)
      )
        fail("JOURNAL_DENIED");
      const raw = await readBoundedExplorerFile(
        { root: location.root, relativePath: location.name },
        1048576,
      );
      const data = Envelope.parse(JSON.parse(Buffer.from(raw).toString("utf8")));
      const { contentDigest, ...storedContent } = data;
      if (contentDigest !== digest(storedContent)) fail("JOURNAL_CORRUPT");
      if (
        data.binding !== empty.binding ||
        data.records.some((record) => record.plan.workspaceId !== identity.workspaceId)
      )
        fail("JOURNAL_DENIED");
      return data;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return empty;
      if (error instanceof Error && error.message.startsWith("GIT_TOOLS_")) throw error;
      fail("JOURNAL_CORRUPT");
    }
  }
  async save(
    identity: ReplayRepositoryIdentity,
    data: ReplayJournalEnvelope,
    expectedSequence: number,
  ): Promise<ReplayJournalEnvelope> {
    const parsed = Envelope.parse(data);
    if (
      parsed.binding !== this.binding(identity) ||
      parsed.records.some((record) => record.plan.workspaceId !== identity.workspaceId)
    )
      fail("JOURNAL_LIMIT");
    const { contentDigest: _oldDigest, ...content } = parsed;
    const nextContent = { ...content, sequence: expectedSequence + 1 };
    const next = { ...nextContent, contentDigest: digest(nextContent) };
    // Match writeJsonFileAtomic exactly, including the final sequence and digest.
    if (Buffer.byteLength(JSON.stringify(next, null, 2), "utf8") > 1048576) fail("JOURNAL_LIMIT");
    const current = await this.load(identity);
    if (current.sequence !== expectedSequence) fail("JOURNAL_STALE");
    const location = await this.location(identity, true);
    if (!location) fail("JOURNAL_DENIED");
    const file = path.join(location.root, location.name);
    try {
      const stats = await lstat(file);
      if (!stats.isFile() || stats.isSymbolicLink() || stats.nlink !== 1) fail("JOURNAL_DENIED");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    await this.writeAtomic(file, next);
    const stats = await lstat(file);
    if (
      !stats.isFile() ||
      stats.isSymbolicLink() ||
      stats.nlink !== 1 ||
      (await realpath(file)) !== file
    )
      fail("JOURNAL_DENIED");
    await chmod(file, 0o600);
    return next;
  }
  newRecord(plan: ValidatedReplayPlan, emptyFacts: Record<string, boolean>): ReplayJournalRecord {
    return { plan, savedAtMs: Date.now(), phase: "planned", emptyFacts };
  }
}
