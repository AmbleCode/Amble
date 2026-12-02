import { createHash, randomUUID } from "node:crypto";
import { mkdir, open, readdir, readFile, rename, rm, stat } from "node:fs/promises";
import { basename, join } from "node:path";
import { z } from "zod";
import {
  EnvironmentIdSchema,
  EnvironmentRecipeResultSchema,
  EnvironmentRecipeSchema,
  EnvironmentRuntimeSchema,
  type EnvironmentScope,
} from "@getpaseo/protocol/workspace-environments";
import { EnvironmentError } from "./errors.js";
import type { EnvironmentStore } from "./ports.js";

export const PersistedEnvironmentSchema = z
  .object({
    version: z.literal(1),
    runtime: EnvironmentRuntimeSchema,
    recipe: EnvironmentRecipeSchema,
    result: EnvironmentRecipeResultSchema.nullable(),
    // Durable idempotency within this runtime. Never evict and risk replaying a prior operation.
    operations: z
      .array(
        z
          .object({
            id: EnvironmentIdSchema,
            reviewId: EnvironmentIdSchema,
          })
          .strict(),
      )
      .max(1024)
      .refine(
        (operations) =>
          new Set(operations.map((operation) => operation.id)).size === operations.length,
      ),
  })
  .strict();
export type PersistedEnvironment = z.infer<typeof PersistedEnvironmentSchema>;

export function scopeKey(scope: EnvironmentScope): string {
  return createHash("sha256")
    .update(JSON.stringify([scope.projectId, scope.workspaceId]))
    .digest("hex");
}

/** Host-private data only. Repository reads/writes belong to the injected project gateway. */
export class FileEnvironmentStore implements EnvironmentStore {
  constructor(private readonly directory: string) {}

  async list(): Promise<PersistedEnvironment[]> {
    try {
      await mkdir(this.directory, { recursive: true, mode: 0o700 });
      const files = (await readdir(this.directory)).filter((file) =>
        /^[a-f0-9]{64}\.json$/.test(file),
      );
      const records: PersistedEnvironment[] = [];
      for (const file of files) records.push(await this.readPath(join(this.directory, file)));
      return records;
    } catch {
      throw new EnvironmentError("ENVIRONMENT_STORAGE");
    }
  }

  async read(scope: EnvironmentScope): Promise<PersistedEnvironment | null> {
    try {
      const record = await this.readPath(join(this.directory, `${scopeKey(scope)}.json`));
      if (scopeKey(record.runtime.scope) !== scopeKey(scope))
        throw new EnvironmentError("ENVIRONMENT_STORAGE");
      return record;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw new EnvironmentError("ENVIRONMENT_STORAGE");
    }
  }

  private async readPath(path: string): Promise<PersistedEnvironment> {
    if ((await stat(path)).size > 512 * 1024) throw new EnvironmentError("ENVIRONMENT_STORAGE");
    const record = PersistedEnvironmentSchema.parse(JSON.parse(await readFile(path, "utf8")));
    const hash = createHash("sha256").update(JSON.stringify(record.recipe)).digest("hex");
    if (
      hash !== record.runtime.recipeHash ||
      basename(path) !== `${scopeKey(record.runtime.scope)}.json`
    )
      throw new EnvironmentError("ENVIRONMENT_STORAGE");
    return record;
  }

  async write(record: PersistedEnvironment, options?: { assertCurrent?(): void }): Promise<void> {
    const temporary = join(this.directory, `${scopeKey(record.runtime.scope)}.${randomUUID()}.tmp`);
    try {
      options?.assertCurrent?.();
      const contents = JSON.stringify(PersistedEnvironmentSchema.parse(record));
      if (Buffer.byteLength(contents) > 512 * 1024)
        throw new EnvironmentError("ENVIRONMENT_STORAGE");
      await mkdir(this.directory, { recursive: true, mode: 0o700 });
      const handle = await open(temporary, "wx", 0o600);
      try {
        await handle.writeFile(contents);
        await handle.sync();
      } finally {
        await handle.close();
      }
      options?.assertCurrent?.();
      await rename(temporary, join(this.directory, `${scopeKey(record.runtime.scope)}.json`));
    } catch {
      throw new EnvironmentError("ENVIRONMENT_STORAGE");
    } finally {
      await rm(temporary, { force: true }).catch(() => undefined);
    }
  }
}
