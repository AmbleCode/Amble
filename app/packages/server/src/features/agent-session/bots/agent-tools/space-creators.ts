import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

/**
 * Which Bot created which Space. Kept on this computer beside the Bots document rather than in it,
 * so the shared Bots document schema (and every older peer that parses it) is unchanged. A missing
 * entry means the owner (or a client) made the Space, and only an owner agent may delete it.
 */
export interface SpaceCreatorStore {
  read(): Promise<Record<string, string>>;
  write(creators: Record<string, string>): Promise<void>;
}

const FileSchema = z.record(z.string().min(1).max(120), z.string().min(1).max(120));

export function createFileSpaceCreatorStore(filePath: string): SpaceCreatorStore {
  return {
    read: async () => {
      let text: string;
      try {
        text = await readFile(filePath, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
        throw error;
      }
      const parsed = FileSchema.safeParse(JSON.parse(text));
      if (!parsed.success) throw new Error("CHORDS_SPACE_CREATORS_INVALID");
      return parsed.data;
    },
    write: async (creators) => {
      await mkdir(path.dirname(filePath), { recursive: true });
      const temp = `${filePath}.${process.pid}.tmp`;
      await writeFile(temp, JSON.stringify(creators), "utf8");
      await rename(temp, filePath);
    },
  };
}

/** A Bot may hold this many created Spaces; the document caps all Spaces at 64. */
export const MAX_BOT_CREATED_SPACES = 16;
