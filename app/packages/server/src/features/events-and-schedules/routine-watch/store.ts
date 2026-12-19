// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import { createHash, randomUUID } from "node:crypto";
import { chmod, mkdir, open, readFile, rename, rm, stat } from "node:fs/promises";
import { basename, join } from "node:path";
import { MAX_STATE_BYTES, WatchStateSchema, type WatchState } from "./contracts.js";

const MAX_WATCH_ID_CHARS = 512;
const WATCH_FILE_NAME = /^[a-f0-9]{64}\.json$/u;

export type RoutineWatchStoreErrorCode =
  | "INVALID_WATCH_ID"
  | "INVALID_STATE"
  | "CORRUPT_STATE"
  | "STATE_TOO_LARGE"
  | "STORAGE_UNAVAILABLE";

export class RoutineWatchStoreError extends Error {
  constructor(
    readonly code: RoutineWatchStoreErrorCode,
    message: string = code,
  ) {
    super(message);
    this.name = "RoutineWatchStoreError";
  }
}

export interface RoutineWatchStore {
  load(watchId: string): Promise<WatchState | null>;
  save(watchId: string, state: WatchState): Promise<void>;
  remove(watchId: string): Promise<void>;
}

function watchFileHash(watchId: string): string {
  if (
    typeof watchId !== "string" ||
    watchId.length === 0 ||
    watchId.length > MAX_WATCH_ID_CHARS ||
    watchId.trim().length === 0 ||
    watchId === "." ||
    watchId.includes("..") ||
    watchId.includes("\0") ||
    /[\\/]/u.test(watchId)
  ) {
    throw new RoutineWatchStoreError("INVALID_WATCH_ID", "Invalid routine watch id.");
  }
  return createHash("sha256").update(watchId, "utf8").digest("hex");
}

function watchFilePath(directory: string, watchId: string): string {
  const fileName = `${watchFileHash(watchId)}.json`;
  if (!WATCH_FILE_NAME.test(fileName)) {
    throw new RoutineWatchStoreError("INVALID_WATCH_ID", "Invalid routine watch id.");
  }
  return join(directory, fileName);
}

async function ensurePrivateDirectory(directory: string): Promise<void> {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  if (process.platform !== "win32") await chmod(directory, 0o700).catch(() => undefined);
}

function unavailable(message: string): RoutineWatchStoreError {
  return new RoutineWatchStoreError("STORAGE_UNAVAILABLE", message);
}

export function createRoutineWatchStore(directory: string): RoutineWatchStore {
  if (typeof directory !== "string" || directory.trim().length === 0) {
    throw new TypeError("Routine watch store directory must be a non-empty path.");
  }

  return {
    async load(watchId) {
      const filePath = watchFilePath(directory, watchId);
      let fileStat;
      try {
        fileStat = await stat(filePath);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
       throw unavailable("Routine watch state could not be read.");
      }
      if (!fileStat.isFile()) {
        throw new RoutineWatchStoreError(
          "CORRUPT_STATE",
          "Routine watch state is not a regular file.",
        );
      }
      if (fileStat.size > MAX_STATE_BYTES) {
        throw new RoutineWatchStoreError(
          "STATE_TOO_LARGE",
          "Routine watch state exceeds the size bound.",
        );
      }
      let raw: string;
      try {
        raw = await readFile(filePath, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw unavailable("Routine watch state could not be read.");
      }
      if (Buffer.byteLength(raw, "utf8") > MAX_STATE_BYTES) {
        throw new RoutineWatchStoreError(
          "STATE_TOO_LARGE",
          "Routine watch state exceeds the size bound.",
        );
      }
      let json: unknown;
      try {
        json = JSON.parse(raw);
      } catch {
        throw new RoutineWatchStoreError(
          "CORRUPT_STATE",
          "Routine watch state is not valid JSON.",
        );
      }
      const parsed = WatchStateSchema.safeParse(json);
      if (!parsed.success) {
        throw new RoutineWatchStoreError(
          "CORRUPT_STATE",
          "Routine watch state does not match the schema.",
        );
      }
      return parsed.data;
    },

    async save(watchId, state) {
      const filePath = watchFilePath(directory, watchId);
      const parsed = WatchStateSchema.safeParse(state);
      if (!parsed.success) {
        throw new RoutineWatchStoreError(
          "INVALID_STATE",
          "Routine watch state does not match the schema.",
        );
      }
      const body = JSON.stringify(parsed.data);
      if (Buffer.byteLength(body, "utf8") > MAX_STATE_BYTES) {
        throw new RoutineWatchStoreError(
          "STATE_TOO_LARGE",
          "Routine watch state exceeds the size bound.",
        );
      }
      let temporary: string | undefined;
      try {
        await ensurePrivateDirectory(directory);
        temporary = join(
          directory,
          `.${basename(filePath)}.${process.pid}.${randomUUID()}.tmp`,
        );
        const handle = await open(temporary, "wx", 0o600);
        try {
          await handle.writeFile(body, "utf8");
          await handle.sync();
        } finally {
          await handle.close();
        }
        await rename(temporary, filePath);
        temporary = undefined;
        if (process.platform !== "win32") await chmod(filePath, 0o600).catch(() => undefined);
      } catch (error) {
         if (error instanceof RoutineWatchStoreError) throw error;
        throw unavailable("Routine watch state could not be written.");
      } finally {
        if (temporary !== undefined) await rm(temporary, { force: true }).catch(() => undefined);
      }
    },

    async remove(watchId) {
      const filePath = watchFilePath(directory, watchId);
      try {
        await rm(filePath, { force: true });
      } catch {
        throw unavailable("Routine watch state could not be removed.");
      }
    },
  };
}
