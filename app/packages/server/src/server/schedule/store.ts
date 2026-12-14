// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { RESPONSIBILITY_ID_PREFIX } from "@getpaseo/protocol/bots-compat-aliases";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, readdir, rm, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import type { Logger } from "pino";
import {
  StoredScheduleSchema,
  type ScheduleTarget,
  type StoredSchedule,
} from "@getpaseo/protocol/schedule/types";
import { writeJsonFileAtomic } from "../atomic-file.js";
import { classifyCorruptContent, quarantineIfCorrupt } from "../corrupt-file-quarantine.js";

export class InvalidScheduleIdError extends Error {
  constructor(id: string) {
    super(`Invalid schedule id: ${JSON.stringify(id)}`);
    this.name = "InvalidScheduleIdError";
  }
}

/**
 * Modified by Amble: Paseo accepts only `[a-zA-Z0-9_-]`. Saved schedules with older names (spaces,
 * dots, other scripts) must stay readable, so any opaque name is valid except dot segments,
 * separators, drive/stream syntax and control characters.
 */
export function isValidScheduleId(id: string): boolean {
  if (typeof id !== "string" || !id || id === "." || id === "..") return false;
  if (/[\\/:]/.test(id)) return false;
  for (const character of id) {
    if (character.charCodeAt(0) < 32) return false;
  }
  return true;
}

function generateScheduleId(): string {
  return randomBytes(4).toString("hex");
}

type ScheduleUpdater = (schedule: StoredSchedule) => StoredSchedule | Promise<StoredSchedule>;

interface ScheduleNameTargetUpsert {
  beforeWrite?: (schedule: StoredSchedule) => void;
  create: () => Omit<StoredSchedule, "id"> | Promise<Omit<StoredSchedule, "id">>;
  update: ScheduleUpdater;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value && typeof value === "object") {
    const source = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(source)
        .sort()
        .map((key) => [key, canonicalize(source[key])]),
    );
  }
  return value;
}

function normalizeScheduleName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error("Schedule name is required");
  }
  return trimmed;
}

function normalizeOptionalScheduleName(name: string | null): string | null {
  if (name === null) {
    return null;
  }
  const trimmed = name.trim();
  return trimmed ? trimmed : null;
}

function targetIdentity(target: ScheduleTarget): unknown {
  if (target.type === "agent") {
    return {
      type: target.type,
      agentId: target.agentId,
    };
  }

  // Archive on finish decides what happens after a run, not what runs, so a
  // repeated create that only changes it refreshes the existing schedule.
  const { archiveOnFinish: _archiveOnFinish, ...config } = target.config;
  return {
    type: target.type,
    config,
  };
}

function nameTargetIdentityKey(name: string, target: ScheduleTarget): string {
  return JSON.stringify(
    canonicalize({
      name: normalizeScheduleName(name),
      target: targetIdentity(target),
    }),
  );
}

function isSameTarget(left: ScheduleTarget, right: ScheduleTarget): boolean {
  return JSON.stringify(canonicalize(left)) === JSON.stringify(canonicalize(right));
}

function matchesNameAndTarget(
  schedule: StoredSchedule,
  name: string,
  target: ScheduleTarget,
): boolean {
  const scheduleName = normalizeOptionalScheduleName(schedule.name);
  return (
    schedule.status !== "completed" &&
    scheduleName !== null &&
    scheduleName === normalizeScheduleName(name) &&
    nameTargetIdentityKey(scheduleName, schedule.target) === nameTargetIdentityKey(name, target)
  );
}

function parseStoredSchedule(
  content: string,
): { success: true; data: StoredSchedule } | { success: false; error: unknown } {
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch (error) {
    return { success: false, error };
  }
  const parsed = StoredScheduleSchema.safeParse(json);
  if (!parsed.success) {
    return parsed;
  }
  if (!isValidScheduleId(parsed.data.id)) {
    return { success: false, error: new InvalidScheduleIdError(parsed.data.id) };
  }
  return parsed;
}

async function readScheduleFile(filePath: string): Promise<string | null> {
  try {
    return await readFile(filePath, "utf-8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

type ParsedScheduleFile = ReturnType<typeof parseStoredSchedule>;

interface CachedScheduleFile {
  version: string;
  parsed: ParsedScheduleFile;
}

// Identifies one version of a file. Every write replaces the file through a rename,
// so a changed schedule gets a new inode, and the modification time and size cover the rest.
async function readFileVersion(filePath: string): Promise<string | null> {
  try {
    const { ino, size, mtimeNs } = await stat(filePath, { bigint: true });
    return `${ino}:${size}:${mtimeNs}`;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

export class ScheduleStore {
  private unloadRevision = 0;
  private unloadWrites = 0;

  /** Positive idle proof; any pending or intervening schedule mutation invalidates it. */
  async captureIdleRuntimeGuard(agentId: string): Promise<() => boolean> {
    const revision = this.unloadRevision;
    const schedules = await this.list();
    const blocked = schedules.some(
      (schedule) =>
        schedule.target.type === "agent" &&
        schedule.target.agentId === agentId &&
        (schedule.status === "active" || schedule.runs.some((run) => run.status === "running")),
    );
    return () =>
      !blocked &&
      this.reportedInvalidFiles.size === 0 &&
      revision === this.unloadRevision &&
      this.unloadWrites === 0 &&
      this.scheduleMutations.size === 0 &&
      this.identityMutations.size === 0;
  }
  private readonly resolvedDir: string;
  private cachedFiles = new Map<string, CachedScheduleFile>();
  private readonly scheduleMutations = new Map<string, Promise<unknown>>();
  private readonly identityMutations = new Map<string, Promise<unknown>>();
  private reportedInvalidFiles = new Set<string>();
  /** Corrupt schedule files moved aside since this process started. */
  quarantinedFileCount = 0;

  constructor(
    private readonly dir: string,
    private readonly logger: Logger,
    private readonly onChange?: (schedule: StoredSchedule, change: "write" | "delete") => void,
  ) {
    this.resolvedDir = resolve(dir);
  }

  private filePath(id: string): string {
    // IDs are opaque saved names, not paths. Retain legacy names instead of
    // requiring today's generated hex format; reject both separator styles and
    // Windows drive/alternate-stream syntax before touching a caller's target.
    if (!isValidScheduleId(id)) throw new InvalidScheduleIdError(id);
    for (const character of id) {
      if (character.charCodeAt(0) < 32) throw new Error("Invalid schedule id");
    }
    const directory = this.resolvedDir;
    const target = resolve(directory, `${id}.json`);
    if (dirname(target) !== directory) throw new Error("Invalid schedule id");
    return target;
  }

  private async ensureDir(): Promise<void> {
    await mkdir(this.dir, { recursive: true });
  }

  // The service lists schedules on every tick, and finished schedules are kept, so a file is
  // read and parsed only when its version changes. A file that is not a valid schedule is
  // reported when it first appears rather than once per second.
  async list(): Promise<StoredSchedule[]> {
    await this.ensureDir();
    const entries = await readdir(this.dir, { withFileTypes: true });
    const previousFiles = this.cachedFiles;
    const files = await Promise.all(
      entries
        .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
        .map(async (entry) => {
          const filePath = join(this.dir, entry.name);
          const version = await readFileVersion(filePath);
          if (version === null) {
            return null;
          }
          const cached = previousFiles.get(filePath);
          if (cached?.version === version) {
            return { filePath, version, parsed: cached.parsed, retryQuarantine: false };
          }
          const content = await readScheduleFile(filePath);
          if (content === null) return null;
          const parsed = parseStoredSchedule(content);
          if (
            !parsed.success &&
            (await quarantineIfCorrupt({
              filePath,
              storeDir: this.dir,
              storeLabel: "schedule",
              logger: this.logger,
            }))
          ) {
            this.quarantinedFileCount += 1;
            return null;
          }
          return {
            filePath,
            version,
            parsed,
            retryQuarantine:
              !parsed.success && classifyCorruptContent(Buffer.from(content)) !== null,
          };
        }),
    ).then((items) => items.filter((item) => item !== null));
    const schedules: StoredSchedule[] = [];
    const invalidFiles = new Set<string>();
    const cachedFiles = new Map<string, CachedScheduleFile>();
    for (const file of files) {
      if (!file) {
        continue;
      }
      const { filePath, version, parsed } = file;
      if (!file.retryQuarantine) cachedFiles.set(filePath, { version, parsed });
      if (parsed.success) {
        schedules.push(structuredClone(parsed.data));
        continue;
      }
      invalidFiles.add(filePath);
      if (!this.reportedInvalidFiles.has(filePath)) {
        this.logger.error({ err: parsed.error, filePath }, "Skipping invalid schedule file");
      }
    }
    this.cachedFiles = cachedFiles;
    this.reportedInvalidFiles = invalidFiles;
    return schedules.sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  async get(id: string): Promise<StoredSchedule | null> {
    const filePath = this.filePath(id);
    await this.ensureDir();
    const content = await readScheduleFile(filePath);
    if (content === null) {
      return null;
    }
    const schedule = StoredScheduleSchema.parse(JSON.parse(content));
    if (!isValidScheduleId(schedule.id)) {
      throw new InvalidScheduleIdError(schedule.id);
    }
    return schedule;
  }

  async create(
    schedule: Omit<StoredSchedule, "id">,
    beforeWrite?: (schedule: StoredSchedule) => void,
  ): Promise<StoredSchedule> {
    const created = StoredScheduleSchema.parse({ ...schedule, id: generateScheduleId() });
    return this.serializeScheduleMutation(created.id, async () => {
      beforeWrite?.(created);
      await this.write(created);
      return created;
    });
  }

  /** Trusted exact identity. The durable receipt is never recycled, including after completion. */
  async createReserved(
    id: string,
    digest: string,
    schedule: Omit<StoredSchedule, "id">,
    assertCurrent: () => void,
  ): Promise<StoredSchedule> {
    if (
      !new RegExp("^" + RESPONSIBILITY_ID_PREFIX + "[a-f0-9-]{36}$").test(id) ||
      !/^[a-f0-9]{64}$/.test(digest)
    )
      throw new Error("SCHEDULE_RESERVATION_INVALID");
    return this.serializeScheduleMutation(id, async () => {
      await this.ensureDir();
      const receiptPath = `${this.filePath(id)}.reservation`;
      let receipt: { digest: string; committed: boolean } | null = null;
      try {
        const raw: unknown = JSON.parse(await readFile(receiptPath, "utf8"));
        if (
          !raw ||
          typeof raw !== "object" ||
          !("digest" in raw) ||
          !("committed" in raw) ||
          typeof raw.digest !== "string" ||
          typeof raw.committed !== "boolean"
        )
          throw new Error("SCHEDULE_RESERVATION_INVALID");
        receipt = { digest: raw.digest, committed: raw.committed };
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
      if (receipt && receipt.digest !== digest) throw new Error("SCHEDULE_RESERVATION_CONFLICT");
      const existing = await this.get(id);
      const proposed = StoredScheduleSchema.parse({ ...schedule, id });
      if (existing) {
        if (
          !receipt ||
          JSON.stringify(
            canonicalize({
              prompt: existing.prompt,
              target: existing.target,
              cadence: existing.cadence,
            }),
          ) !==
            JSON.stringify(
              canonicalize({
                prompt: proposed.prompt,
                target: proposed.target,
                cadence: proposed.cadence,
              }),
            )
        )
          throw new Error("SCHEDULE_RESERVATION_CONFLICT");
        assertCurrent();
        if (!receipt.committed) await writeJsonFileAtomic(receiptPath, { digest, committed: true });
        assertCurrent();
        return existing;
      }
      if (receipt?.committed) throw new Error("SCHEDULE_RESERVATION_UNKNOWN");
      assertCurrent();
      if (!receipt) await writeJsonFileAtomic(receiptPath, { digest, committed: false });
      assertCurrent();
      await this.write(proposed);
      assertCurrent();
      await writeJsonFileAtomic(receiptPath, { digest, committed: true });
      assertCurrent();
      return proposed;
    });
  }

  async update(id: string, updater: ScheduleUpdater): Promise<StoredSchedule | null> {
    this.filePath(id);
    return this.serializeScheduleMutation(id, async () => {
      const current = await this.get(id);
      if (!current) {
        return null;
      }
      const next = await updater(current);
      if (next === current) {
        return current;
      }
      if (next.id !== id) {
        throw new Error(`Schedule update cannot change id: ${id}`);
      }
      const updated = StoredScheduleSchema.parse(next);
      await this.write(updated);
      return updated;
    });
  }

  async upsertByNameAndTarget(
    name: string,
    target: ScheduleTarget,
    options: ScheduleNameTargetUpsert,
  ): Promise<StoredSchedule> {
    const identity = nameTargetIdentityKey(name, target);
    return this.serializeIdentityMutation(identity, async () => {
      while (true) {
        const matches = (await this.list()).filter((schedule) =>
          matchesNameAndTarget(schedule, name, target),
        );
        const existing =
          matches.find((schedule) => isSameTarget(schedule.target, target)) ?? matches[0];
        if (!existing) {
          const created = StoredScheduleSchema.parse({
            ...(await options.create()),
            id: generateScheduleId(),
          });
          if (!matchesNameAndTarget(created, name, target)) {
            throw new Error("Created schedule does not match requested identity");
          }
          return this.serializeScheduleMutation(created.id, async () => {
            options.beforeWrite?.(created);
            await this.write(created);
            return created;
          });
        }

        const updated = await this.updateMatchedSchedule(
          existing.id,
          name,
          target,
          async (current) => {
            const next = await options.update(current);
            options.beforeWrite?.(next);
            return next;
          },
        );
        if (updated) {
          return updated;
        }
      }
    });
  }

  private async write(schedule: StoredSchedule): Promise<void> {
    this.unloadRevision++;
    this.unloadWrites++;
    try {
      await this.ensureDir();
      await writeJsonFileAtomic(this.filePath(schedule.id), schedule);
      this.onChange?.(schedule, "write");
    } finally {
      this.unloadWrites--;
      this.unloadRevision++;
    }
  }

  async delete(
    id: string,
    assertDeletable?: (schedule: StoredSchedule | null) => void,
  ): Promise<void> {
    const filePath = this.filePath(id);
    await this.serializeScheduleMutation(id, async () => {
      const content = await readScheduleFile(filePath);
      const parsed = content === null ? null : parseStoredSchedule(content);
      const schedule = parsed?.success ? parsed.data : null;
      assertDeletable?.(schedule);
      await rm(filePath, { force: true });
      if (schedule) {
        this.onChange?.(schedule, "delete");
      }
    });
  }

  private async serializeScheduleMutation<T>(
    scheduleId: string,
    mutation: () => Promise<T>,
  ): Promise<T> {
    return this.serializeMutation(this.scheduleMutations, scheduleId, mutation);
  }

  private async serializeIdentityMutation<T>(
    identity: string,
    mutation: () => Promise<T>,
  ): Promise<T> {
    return this.serializeMutation(this.identityMutations, identity, mutation);
  }

  private async serializeMutation<T>(
    promises: Map<string, Promise<unknown>>,
    key: string,
    mutation: () => Promise<T>,
  ): Promise<T> {
    const previous = promises.get(key) ?? Promise.resolve();
    this.unloadRevision++;
    const next = previous.catch(() => undefined).then(mutation);
    promises.set(key, next);
    try {
      return await next;
    } finally {
      if (promises.get(key) === next) {
        promises.delete(key);
      }
    }
  }

  private async updateMatchedSchedule(
    id: string,
    name: string,
    target: ScheduleTarget,
    updater: ScheduleUpdater,
  ): Promise<StoredSchedule | null> {
    return this.serializeScheduleMutation(id, async () => {
      const current = await this.get(id);
      if (!current || !matchesNameAndTarget(current, name, target)) {
        return null;
      }
      const next = await updater(current);
      if (next.id !== id) {
        throw new Error(`Schedule update cannot change id: ${id}`);
      }
      const updated = StoredScheduleSchema.parse(next);
      if (!matchesNameAndTarget(updated, name, target)) {
        throw new Error("Updated schedule does not match requested identity");
      }
      await this.write(updated);
      return updated;
    });
  }
}
