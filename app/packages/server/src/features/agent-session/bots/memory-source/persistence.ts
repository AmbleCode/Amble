import { lstat, readFile } from "node:fs/promises";
import path from "node:path";
import { writePrivateFileAtomic } from "../../../../server/private-files.js";
import {
  BotsMemorySourceError,
  type MemorySourcePersistence,
  type MemorySourceState,
} from "./contracts.js";

const FILE_NAME = "sources.json";
/** 32 sources of at most 4 KiB of text plus their sealed operations. */
const MAX_FILE_BYTES = 2 * 1024 * 1024;

/** Host-owned file under <paseoHome>/song/memory-sources. A single service owns writes. */
export class FileMemorySourcePersistence implements MemorySourcePersistence {
  constructor(private readonly directory: string) {}

  async load(): Promise<unknown | null> {
    const target = path.join(this.directory, FILE_NAME);
    try {
      const stat = await lstat(target);
      if (!stat.isFile() || stat.size > MAX_FILE_BYTES)
        throw new BotsMemorySourceError("SONG_MEMORY_SOURCE_UNAVAILABLE");
      const parsed: unknown = JSON.parse(await readFile(target, "utf8"));
      if (parsed === null) throw new BotsMemorySourceError("SONG_MEMORY_SOURCE_UNAVAILABLE");
      return parsed;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw new BotsMemorySourceError("SONG_MEMORY_SOURCE_UNAVAILABLE");
    }
  }

  async save(state: MemorySourceState): Promise<void> {
    const bytes = JSON.stringify(state);
    if (Buffer.byteLength(bytes) > MAX_FILE_BYTES)
      throw new BotsMemorySourceError("SONG_MEMORY_SOURCE_LIMIT");
    await writePrivateFileAtomic(path.join(this.directory, FILE_NAME), bytes);
  }
}
