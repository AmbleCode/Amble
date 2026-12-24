// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { RESPONSIBILITY_ID_PREFIX } from "@getpaseo/protocol/bots-compat-aliases";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, readdir, rm, stat } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import type { Logger } from "pino";
import {
  StoredScheduleSchema,
  type ScheduleTarget,
  type StoredSchedule,
} from "@getpaseo/protocol/schedule/types";
import { isPathInsideRoot } from "../../utils/path.js";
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

// The service and Bot folder moves each open a store on the same directory.
const directoryRevisions = new Map<string, number>();

export class ScheduleStore {
  private unloadRevision = 0;
  private unloadWrites = 0;

  /** Positive idle proof; any pending or intervening schedule mutation invalidates it. */
  async captureIdleRuntimeGuard(agentId: string): Promise<() => boolean> {
    const revision = this.unloadRevision;
    const schedules = await this.list();
    const directoryRevision = this.seenRevision;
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
      directoryRevision === this.directoryRevision() &&
      this.unloadWrites === 0 &&
      this.scheduleMutations.size === 0 &&
      this.identityMutations.size === 0;
  }
  private readonly resolvedDir: string;
  private loaded = false;
  private loading: Promise<void> | null = null;
  private seenRevision = 0;
  private cachedFiles = new Map<string, CachedScheduleFile>();
  private readonly schedules = new Map<string, StoredSchedule>();
  private readonly activeIds = new Set<string>();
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
    if (!isValidScheduleId(id)) {
      throw new InvalidScheduleIdError(id);
    }
    const resolvedPath = resolve(this.resolvedDir, `${id}.json`);
    if (
      !isPathInsideRoot(this.resolvedDir, resolvedPath) ||
      dirname(resolvedPath) !== this.resolvedDir ||
      basename(resolvedPath) !== `${id}.json`
    ) {
      throw new InvalidScheduleIdError(id);
    }
    return resolvedPath;
  }

  private trackSchedule(schedule: StoredSchedule): void {
    this.schedules.set(schedule.id, schedule);
    if (schedule.status === "active") {
      this.activeIds.add(schedule.id);
    } else {
      this.activeIds.delete(schedule.id);
    }
  }

  private async reload(): Promise<void> {
    // Repeat when a write lands during the read, so an older snapshot cannot replace it.
    do {
      this.seenRevision = this.directoryRevision();
      await this.loadFromDisk();
    } while (this.seenRevision !== this.directoryRevision());
  }

  private async ensureLoaded(): Promise<void> {
    // A reload records the directory revision before it reads, so a caller arriving mid-reload
    // would see a current revision and return the previous snapshot. Wait for the reload first.
    while (this.loading || !this.loaded || this.seenRevision !== this.directoryRevision()) {
      // A failed initial load is retried by the next caller.
      this.loading ??= this.reload().finally(() => {
        this.loading = null;
      });
      await this.loading;
    }
  }

  private directoryRevision(): number {
    return directoryRevisions.get(this.resolvedDir) ?? 0;
  }

  /** Call after this store changed a file, so other stores on the directory reload. */
  private announceChange(): void {
    const previous = this.directoryRevision();
    directoryRevisions.set(this.resolvedDir, previous + 1);
    if (this.seenRevision === previous) this.seenRevision = previous + 1;
  }

  private async ensureDir(): Promise<void> {
    await mkdir(this.dir, { recursive: true });
  }

  // Finished schedules are kept, so a reload reads and parses a file only when its version
  // changed. A file that is not a valid schedule is reported when it first appears.
  private async loadFromDisk(): Promise<void> {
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
            fileName: entry.name,
            filePath,
            version,
            parsed,
            retryQuarantine:
              !parsed.success && classifyCorruptContent(Buffer.from(content)) !== null,
          };
        }),
    ).then((items) => items.filter((item) => item !== null));
    const schedules = new Map<string, StoredSchedule>();
    const invalidFiles = new Set<string>();
    const cachedFiles = new Map<string, CachedScheduleFile>();
    for (const file of files) {
      if (!file) {
        continue;
      }
      const { filePath, version, parsed } = file;
      if (!file.retryQuarantine) cachedFiles.set(filePath, { version, parsed });
      if (!parsed.success) {
        invalidFiles.add(filePath);
        if (!this.reportedInvalidFiles.has(filePath)) {
          this.logger.error({ err: parsed.error, filePath }, "Skipping invalid schedule file");
        }
        continue;
      }
      const expectedFileName = `${parsed.data.id}.json`;
      if (file.fileName !== expectedFileName) {
        this.logger.error(
          {
            filePath: filePath,
            scheduleId: parsed.data.id,
            expectedFileName,
          },
          "Skipping schedule file whose name does not match its id",
        );
        continue;
      }
      schedules.set(parsed.data.id, parsed.data);
    }

    this.schedules.clear();
    this.activeIds.clear();
    for (const schedule of schedules.values()) {
      this.trackSchedule(schedule);
    }
    this.cachedFiles = cachedFiles;
    this.reportedInvalidFiles = invalidFiles;
    this.loaded = true;
  }

  async list(): Promise<StoredSchedule[]> {
    await this.ensureLoaded();
    const schedules: StoredSchedule[] = [];
    for (const schedule of this.schedules.values()) {
      schedules.push(structuredClone(schedule));
    }
    return schedules.sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  async listActive(): Promise<StoredSchedule[]> {
    await this.ensureLoaded();
    const schedules: StoredSchedule[] = [];
    for (const id of this.activeIds) {
      const schedule = this.schedules.get(id);
      if (schedule) {
        schedules.push(structuredClone(schedule));
      }
    }
    return schedules.sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  async get(id: string): Promise<StoredSchedule | null> {
    this.filePath(id);
    await this.ensureLoaded();
    const schedule = this.schedules.get(id);
    return schedule ? structuredClone(schedule) : null;
  }

  async create(
    schedule: Omit<StoredSchedule, "id">,
    beforeWrite?: (schedule: StoredSchedule) => void,
  ): Promise<StoredSchedule> {
    const created = StoredScheduleSchema.parse({ ...schedule, id: generateScheduleId() });
    return this.serializeScheduleMutation(created.id, async () => {
      await this.ensureLoaded();
      beforeWrite?.(created);
      await this.write(created);
      return structuredClone(created);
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
      await this.ensureLoaded();
      const existing = this.schedules.get(id);
      if (!existing) {
        return null;
      }
      const current = structuredClone(existing);
      const next = await updater(current);
      if (next === current) {
        return current;
      }
      if (next.id !== id) {
        throw new Error(`Schedule update cannot change id: ${id}`);
      }
      const updated = StoredScheduleSchema.parse(next);
      await this.write(updated);
      return structuredClone(updated);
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
            await this.ensureLoaded();
            options.beforeWrite?.(created);
            await this.write(created);
            return structuredClone(created);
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
    const filePath = this.filePath(schedule.id);
    const persisted = structuredClone(schedule);
    this.unloadRevision++;
    this.unloadWrites++;
    try {
      await this.ensureDir();
      await writeJsonFileAtomic(filePath, persisted);
      this.trackSchedule(persisted);
      this.announceChange();
      this.onChange?.(structuredClone(persisted), "write");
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
      await this.ensureLoaded();
      const existing = this.schedules.get(id);
      const schedule = existing ? structuredClone(existing) : null;
      assertDeletable?.(schedule);
      await rm(filePath, { force: true });
      this.schedules.delete(id);
      this.activeIds.delete(id);
      this.announceChange();
      if (schedule) {
        this.onChange?.(structuredClone(schedule), "delete");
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
      await this.ensureLoaded();
      const existing = this.schedules.get(id);
      if (!existing || !matchesNameAndTarget(existing, name, target)) {
        return null;
      }
      const current = structuredClone(existing);
      const next = await updater(current);
      if (next.id !== id) {
        throw new Error(`Schedule update cannot change id: ${id}`);
      }
      const updated = StoredScheduleSchema.parse(next);
      if (!matchesNameAndTarget(updated, name, target)) {
        throw new Error("Updated schedule does not match requested identity");
      }
      await this.write(updated);
      return structuredClone(updated);
    });
  }
}
