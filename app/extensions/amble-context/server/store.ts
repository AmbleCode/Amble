import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { excerptSchema, type Excerpt } from "../shared/actions";

const storedSchema = z.object({
  version: z.literal(1),
  workspaceId: z.string(),
  projectId: z.string(),
  items: z.array(excerptSchema).max(100),
});
export interface ContextStore {
  read(workspaceId: string, projectId: string): Promise<Excerpt[]>;
  write(workspaceId: string, projectId: string, items: Excerpt[]): Promise<void>;
}
const MAX_BYTES = 5 * 1024 * 1024;
export function createContextStore(root: string): ContextStore {
  const fileFor = (id: string) =>
    path.join(root, `${createHash("sha256").update(id).digest("hex")}.json`);
  return {
    async read(workspaceId, projectId) {
      try {
        const file = fileFor(workspaceId);
        const info = await stat(file);
        if (info.size > MAX_BYTES) throw new Error("size");
        const data = storedSchema.parse(JSON.parse(await readFile(file, "utf8")));
        if (data.workspaceId !== workspaceId || data.projectId !== projectId)
          throw new Error("scope");
        return data.items;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
        throw new Error(
          "CONTEXT_STORAGE_INVALID: Saved context could not be read. Retained data has not been changed.",
          { cause: error },
        );
      }
    },
    async write(workspaceId, projectId, items) {
      const bytes = JSON.stringify(
        storedSchema.parse({ version: 1, workspaceId, projectId, items }),
      );
      if (Buffer.byteLength(bytes) > MAX_BYTES)
        throw new Error("CONTEXT_STORAGE_LIMIT: Delete an unneeded excerpt before saving another.");
      const file = fileFor(workspaceId);
      const temporary = `${file}.${randomUUID()}.tmp`;
      try {
        await mkdir(root, { recursive: true, mode: 0o700 });
        await writeFile(temporary, bytes, { flag: "wx", mode: 0o600 });
        await rename(temporary, file);
      } catch (error) {
        throw new Error(
          "CONTEXT_SAVE_FAILED: Context could not be saved. Your review remains available for retry.",
          { cause: error },
        );
      } finally {
        await unlink(temporary).catch(() => {});
      }
    },
  };
}
