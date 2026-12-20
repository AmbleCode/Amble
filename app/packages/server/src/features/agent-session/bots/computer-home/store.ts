// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  ComputerHomeError,
  HOME_CHECKPOINT_MAX_TOTAL_BYTES,
  HomeCheckpointSchema,
  HomeIdSchema,
  type HomeCheckpoint,
} from "./contracts.js";

/** Serialised envelope headroom above the decoded 2 MiB home content bound. */
export const COMPUTER_HOME_STORE_MAX_BYTES = HOME_CHECKPOINT_MAX_TOTAL_BYTES + 14 * 1024 * 1024;

export interface ComputerHomeStore {
  readonly directory: string;
  save(homeId: string, checkpoint: HomeCheckpoint): Promise<void>;
  load(homeId: string): Promise<HomeCheckpoint | null>;
  remove(homeId: string): Promise<void>;
}

function parseHomeId(value: unknown): string {
  const parsed = HomeIdSchema.safeParse(value);
  if (!parsed.success) throw new ComputerHomeError("INVALID_HOME_ID");
  return parsed.data;
}

function fileNameForHome(homeId: string): string {
  const digest = createHash("sha256").update(homeId, "utf8").digest("hex");
  return `${digest}.json`;
}

/**
 * Host-private checkpoint store keyed by homeId. Files live under a hashed filename (never the
 * raw homeId), are written to a unique temporary file and atomically renamed into place with
 * owner-only permissions, and are deserialised strictly through HomeCheckpointSchema.
 */
export function createComputerHomeStore(directory: string): ComputerHomeStore {
  if (typeof directory !== "string" || directory.trim().length === 0) {
    throw new TypeError("directory must be a non-empty path");
  }
  let tail: Promise<unknown> = Promise.resolve();
  const serial = <T>(operation: () => Promise<T>): Promise<T> => {
    const next = tail.then(operation);
    tail = next.catch(() => undefined);
    return next;
  };
  const fileFor = (homeId: string) => path.join(directory, fileNameForHome(homeId));

  return {
    directory,

    save(homeId, checkpoint) {
      return serial(async () => {
        const id = parseHomeId(homeId);
        const parsed = HomeCheckpointSchema.safeParse(checkpoint);
        if (!parsed.success) {
          throw new ComputerHomeError("INVALID_CHECKPOINT", parsed.error.message);
        }
        if (parsed.data.homeId !== id) {
          throw new ComputerHomeError(
            "HOME_MISMATCH",
            "Checkpoint homeId must match the saved homeId",
          );
        }
        const serialized = JSON.stringify(parsed.data);
        if (Buffer.byteLength(serialized, "utf8") > COMPUTER_HOME_STORE_MAX_BYTES) {
          throw new ComputerHomeError(
            "CHECKPOINT_TOO_LARGE",
            "Serialized checkpoint exceeds the store bound",
          );
        }
        const name = fileNameForHome(id);
        const target = path.join(directory, name);
        await mkdir(directory, { recursive: true, mode: 0o700 });
        const temporary = path.join(directory, `.${name}-${randomUUID()}.tmp`);
        try {
          await writeFile(temporary, serialized, { mode: 0o600, flag: "wx" });
          await rename(temporary, target);
        } catch (error) {
          await rm(temporary, { force: true }).catch(() => undefined);
          throw error;
        }
      });
    },

    load(homeId) {
      return serial(async () => {
        const id = parseHomeId(homeId);
        const target = fileFor(id);
        try {
          const stat = await lstat(target);
          if (
            !stat.isFile() ||
            stat.isSymbolicLink() ||
            stat.size > COMPUTER_HOME_STORE_MAX_BYTES
          ) {
            return null;
          }
          const raw = JSON.parse(await readFile(target, "utf8")) as unknown;
          const parsed = HomeCheckpointSchema.safeParse(raw);
          if (!parsed.success || parsed.data.homeId !== id) return null;
          return parsed.data;
        } catch {
          return null;
        }
      });
    },

    remove(homeId) {
      return serial(async () => {
        const id = parseHomeId(homeId);
        await rm(fileFor(id), { force: true });
      });
    },
  };
}
