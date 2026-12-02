import { randomUUID } from "node:crypto";
import { lstat, mkdir, open, readFile, rename, rm } from "node:fs/promises";
import path from "node:path";
import {
  emptySkillAuthoringState,
  SkillAuthoringError,
  type SkillAuthoringPersistence,
  type SkillAuthoringState,
} from "./contracts.js";

const MAX_BYTES = 16 * 1024 * 1024;

/** Daemon metadata file. Atomic replace; a symlinked or oversized file is unavailable, not trusted. */
export class FileSkillAuthoringPersistence implements SkillAuthoringPersistence {
  constructor(private readonly file: string) {}
  async load(): Promise<unknown | null> {
    try {
      const info = await lstat(this.file);
      if (!info.isFile() || info.isSymbolicLink() || info.size > MAX_BYTES)
        throw new SkillAuthoringError("SKILL_AUTHORING_UNAVAILABLE");
      return JSON.parse(await readFile(this.file, "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw new SkillAuthoringError("SKILL_AUTHORING_UNAVAILABLE");
    }
  }
  async save(state: SkillAuthoringState): Promise<void> {
    const bytes = JSON.stringify(state);
    if (Buffer.byteLength(bytes) > MAX_BYTES)
      throw new SkillAuthoringError("SKILL_AUTHORING_LIMIT");
    await mkdir(path.dirname(this.file), { recursive: true, mode: 0o700 });
    const temporary = `${this.file}.${randomUUID()}.tmp`;
    try {
      const handle = await open(temporary, "wx", 0o600);
      try {
        await handle.writeFile(bytes, "utf8");
        await handle.sync();
      } finally {
        await handle.close();
      }
      await rename(temporary, this.file);
    } finally {
      await rm(temporary, { force: true });
    }
  }
}

/** In-memory persistence for tests and ephemeral hosts. */
export class MemorySkillAuthoringPersistence implements SkillAuthoringPersistence {
  state: unknown | null = null;
  async load() {
    return this.state === null ? null : structuredClone(this.state);
  }
  async save(state: SkillAuthoringState) {
    this.state = structuredClone(state);
  }
}

function normalize(raw: unknown): SkillAuthoringState {
  const base = emptySkillAuthoringState();
  if (!raw || typeof raw !== "object") return base;
  const value = raw as Partial<SkillAuthoringState>;
  if (value.version !== 1) throw new SkillAuthoringError("SKILL_AUTHORING_UNAVAILABLE");
  return {
    version: 1,
    proposals: Array.isArray(value.proposals) ? value.proposals : [],
    trustedDirectories:
      value.trustedDirectories && typeof value.trustedDirectories === "object"
        ? value.trustedDirectories
        : {},
    nudgesEnabled: value.nudgesEnabled === true,
  };
}

/** Single serialized read-modify-write owner shared by the proposal queue, trust gate and nudges. */
export class SkillAuthoringStore {
  private tail: Promise<unknown> = Promise.resolve();
  private cache: SkillAuthoringState | null = null;
  constructor(private readonly persistence: SkillAuthoringPersistence) {}

  private async current(): Promise<SkillAuthoringState> {
    this.cache ??= normalize(await this.persistence.load());
    return this.cache;
  }
  read<T>(select: (state: Readonly<SkillAuthoringState>) => T): Promise<T> {
    const run = this.tail.then(async () => select(await this.current()));
    this.tail = run.catch(() => undefined);
    return run;
  }
  /** The mutation works on a copy; it is persisted before it becomes visible. */
  update<T>(mutate: (draft: SkillAuthoringState) => T): Promise<T> {
    const run = this.tail.then(async () => {
      const draft = structuredClone(await this.current());
      const result = mutate(draft);
      await this.persistence.save(draft);
      this.cache = draft;
      return result;
    });
    this.tail = run.catch(() => undefined);
    return run;
  }
}
