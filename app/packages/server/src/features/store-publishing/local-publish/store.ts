import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  LocalPublishConfigurationSchema,
  LocalPublishAttemptSchema,
} from "@getpaseo/protocol/local-publish";
import { writeJsonFileAtomic } from "../../../server/atomic-file.js";
import { LocalPublishError, LOCAL_PUBLISH_CODES } from "./errors.js";
import type { LocalPublishStorage, StoredState } from "./types.js";

const scope = z
  .object({ projectId: z.string().min(1).max(200), cwd: z.string().min(1).max(4096) })
  .strict();
const file = z
  .object({
    name: z.string().min(1).max(512),
    size: z.number().int().nonnegative(),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    modifiedAt: z.number(),
    chunks: z
      .array(z.string().regex(/^[a-f0-9]{64}$/))
      .max(32768)
      .optional(),
    fileId: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  })
  .strict();
const release = z
  .object({
    releaseId: z.string().regex(/^[a-f0-9-]{36}$/),
    createdAt: z.string(),
    mode: z.enum(["static", "server", "files"]),
    fileCount: z.number().int().nonnegative().max(20000),
    totalBytes: z
      .number()
      .int()
      .nonnegative()
      .max(1024 * 1024 * 1024),
    config: LocalPublishConfigurationSchema,
    scope,
    files: z.array(file).max(20000),
  })
  .strict();
const app = z
  .object({
    config: LocalPublishConfigurationSchema,
    revision: z.number().int().nonnegative(),
    currentReleaseId: z.string().nullable(),
    releases: z.array(release).max(5),
    retained: z.array(release).max(4096),
    lastBuild: LocalPublishAttemptSchema.nullable(),
    servingEnabled: z.boolean(),
    automaticBuildsPaused: z.boolean(),
    nextBuildAt: z.string().nullable(),
  })
  .strict();
const workspace = z
  .object({
    revision: z.number().int().nonnegative(),
    scope,
    apps: z.record(z.string(), app),
    retiredIds: z.array(z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/)).max(512),
    retained: z.array(release).max(4096),
  })
  .strict();
const stateSchema = z
  .object({ version: z.literal(1), workspaces: z.record(z.string(), workspace) })
  .strict();
export function parseState(value: unknown): StoredState {
  const parsed = stateSchema.safeParse(value);
  if (!parsed.success) throw new LocalPublishError(LOCAL_PUBLISH_CODES.UNAVAILABLE);
  return parsed.data as StoredState;
}
export function emptyState(): StoredState {
  return { version: 1, workspaces: Object.create(null) as StoredState["workspaces"] };
}
export function createLocalPublishStorage(root: string): LocalPublishStorage {
  const filename = path.join(root, "state.json");
  return {
    async read() {
      try {
        if ((await stat(filename)).size > 32 * 1024 * 1024)
          throw new LocalPublishError(LOCAL_PUBLISH_CODES.CAPACITY);
        return JSON.parse(await readFile(filename, "utf8"));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
    },
    async write(state) {
      if (Buffer.byteLength(JSON.stringify(state)) > 32 * 1024 * 1024)
        throw new LocalPublishError(LOCAL_PUBLISH_CODES.CAPACITY);
      await writeJsonFileAtomic(filename, state);
    },
  };
}
