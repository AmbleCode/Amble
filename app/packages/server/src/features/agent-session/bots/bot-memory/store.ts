// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import { createHash, randomUUID } from "node:crypto";
import type { Dirent, Stats } from "node:fs";
import {
  chmod,
  lstat,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import {
  MemoryDocSchema,
  docKey,
  type MemoryDoc,
  type MemoryScope,
} from "./contracts.js";

/** Enough for 1,000 maximum-length facts with JSON escaping. */
export const MEMORY_DOC_MAX_FILE_BYTES = 16 * 1024 * 1024;
const MEMORY_DIRECTORY_MODE = 0o700;
const MEMORY_FILE_MODE = 0o600;
const FILE_NAME_PATTERN = /^[0-9a-f]{64}\.json$/;

export interface BotMemorySummary {
  botId: string;
  spaceId: string | null;
  scope: MemoryScope;
  activeCount: number;
  archivedCount: number;
}

export interface BotMemoryStore {
  load(key: string): Promise<MemoryDoc | null>;
  save(key: string, doc: MemoryDoc): Promise<void>;
  remove(key: string): Promise<void>;
  listSummary(): Promise<BotMemorySummary[]>;
}

export type BotMemoryStoreErrorCode =
  | "invalid_key"
  | "invalid_document"
  | "key_mismatch"
  | "too_large"
  | "corrupt"
  | "io";

export class BotMemoryStoreError extends Error {
  constructor(readonly code: BotMemoryStoreErrorCode) {
    super(code);
    this.name = "BotMemoryStoreError";
  }
}

function fileNameFor(key: string): string {
  return `${createHash("sha256").update(key, "utf8").digest("hex")}.json`;
}

function assertKey(key: string): void {
  if (typeof key !== "string" || key.length === 0 || key.length > 4096) {
    throw new BotMemoryStoreError("invalid_key");
  }
}

async function applyMode(target: string, mode: number): Promise<void> {
  await chmod(target, mode).catch(() => {});
}

function parseDoc(raw: string): MemoryDoc {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new BotMemoryStoreError("corrupt");
  }
  const result = MemoryDocSchema.safeParse(parsed);
  if (!result.success) throw new BotMemoryStoreError("corrupt");
  return result.data;
}

function expectedFileName(doc: MemoryDoc): string {
  return fileNameFor(docKey({ botId: doc.botId, spaceId: doc.spaceId, scope: doc.scope }));
}

/**
 * Host-private per-doc JSON files. Each key maps to a SHA-256 filename, so caller strings never
 * become paths. Writes are validated, bounded, mode-restricted where supported, and atomic.
 */
export function createBotMemoryStore(directory: string): BotMemoryStore {
  async function ensureDirectory(): Promise<void> {
    await mkdir(directory, { recursive: true, mode: MEMORY_DIRECTORY_MODE });
    await applyMode(directory, MEMORY_DIRECTORY_MODE);
  }

  async function readDocFile(target: string, expectedName?: string): Promise<MemoryDoc> {
    let stat: Stats;
    try {
      stat = await lstat(target);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") throw error;
      throw new BotMemoryStoreError("io");
    }
    if (!stat.isFile() || stat.size > MEMORY_DOC_MAX_FILE_BYTES) {
      throw new BotMemoryStoreError("corrupt");
    }
    let raw: string;
    try {
      raw = await readFile(target, "utf8");
    } catch {
      throw new BotMemoryStoreError("io");
    }
    if (Buffer.byteLength(raw, "utf8") > MEMORY_DOC_MAX_FILE_BYTES) {
      throw new BotMemoryStoreError("too_large");
    }
    const doc = parseDoc(raw);
    if (expectedName !== undefined && expectedFileName(doc) !== expectedName) {
      throw new BotMemoryStoreError("corrupt");
    }
    return doc;
  }

  return {
    async load(key) {
      assertKey(key);
      const name = fileNameFor(key);
      const target = path.join(directory, name);
      try {
        const doc = await readDocFile(target, name);
        const expectedKey = docKey({
          botId: doc.botId,
          spaceId: doc.spaceId,
          scope: doc.scope,
        });
        if (expectedKey !== key) throw new BotMemoryStoreError("corrupt");
        return doc;
      } catch (error) {
        if (error instanceof BotMemoryStoreError) throw error;
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw new BotMemoryStoreError("io");
      }
    },

    async save(key, doc) {
      assertKey(key);
      const result = MemoryDocSchema.safeParse(doc);
      if (!result.success) throw new BotMemoryStoreError("invalid_document");
      const validated = result.data;
      const expectedKey = docKey({
        botId: validated.botId,
        spaceId: validated.spaceId,
        scope: validated.scope,
      });
      if (expectedKey !== key) throw new BotMemoryStoreError("key_mismatch");
      let serialized: string;
      try {
        serialized = JSON.stringify(validated);
      } catch {
        throw new BotMemoryStoreError("invalid_document");
      }
      if (Buffer.byteLength(serialized, "utf8") > MEMORY_DOC_MAX_FILE_BYTES) {
        throw new BotMemoryStoreError("too_large");
      }
      try {
        await ensureDirectory();
      } catch {
        throw new BotMemoryStoreError("io");
      }
      const name = fileNameFor(key);
      const target = path.join(directory, name);
      const temporary = path.join(
        directory,
        `.${name}.${process.pid}.${randomUUID()}.tmp`,
      );
      try {
        await writeFile(temporary, serialized, {
          encoding: "utf8",
          mode: MEMORY_FILE_MODE,
          flag: "wx",
        });
        await applyMode(temporary, MEMORY_FILE_MODE);
        await rename(temporary, target);
        await applyMode(target, MEMORY_FILE_MODE);
      } catch {
        await rm(temporary, { force: true }).catch(() => {});
        throw new BotMemoryStoreError("io");
      }
    },

    async remove(key) {
      assertKey(key);
      const target = path.join(directory, fileNameFor(key));
      try {
        await rm(target, { force: true });
      } catch {
        throw new BotMemoryStoreError("io");
      }
    },

    async listSummary() {
      let entries: Dirent[];
      try {
        entries = await readdir(directory, { withFileTypes: true });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
        throw new BotMemoryStoreError("io");
      }
      const summaries: BotMemorySummary[] = [];
      for (const entry of entries) {
        if (!entry.isFile() || !FILE_NAME_PATTERN.test(entry.name)) continue;
        const target = path.join(directory, entry.name);
        let doc: MemoryDoc;
        try {
          doc = await readDocFile(target, entry.name);
        } catch (error) {
          if (error instanceof BotMemoryStoreError) throw error;
          throw new BotMemoryStoreError("io");
        }
        summaries.push({
          botId: doc.botId,
          spaceId: doc.spaceId,
          scope: doc.scope,
          activeCount: doc.facts.length,
          archivedCount: doc.archived.length,
        });
      }
      summaries.sort((a, b) => {
        if (a.botId !== b.botId) return a.botId < b.botId ? -1 : 1;
        if (a.scope !== b.scope) return a.scope < b.scope ? -1 : 1;
        const aSpace = a.spaceId ?? "";
        const bSpace = b.spaceId ?? "";
        if (aSpace < bSpace) return -1;
        if (aSpace > bSpace) return 1;
        return 0;
      });
      return summaries;
    },
  };
}
