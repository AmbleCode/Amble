import { constants, promises as fs } from "node:fs";
import path from "node:path";
import { ensurePrivateDirectory } from "../../../../server/private-files.js";
import { writeJsonFileAtomic } from "../../../../server/atomic-file.js";
import {
  BotsAgentSetupReceiptSchema,
  type BotsAgentSetupPersistence,
  type BotsAgentSetupReceipt,
} from "./setup.js";

const MAX_BYTES = 128 * 1024;
/** Host-private bounded receipts. Corruption and links never become an empty store. */
export class FileBotsAgentSetupPersistence implements BotsAgentSetupPersistence {
  constructor(private readonly directory: string) {}
  private file(key: string) {
    if (!/^[a-f0-9]{64}$/.test(key)) throw new Error("SONG_AGENT_SETUP_INVALID");
    return path.join(this.directory, `${key}.json`);
  }
  async load(key: string): Promise<unknown | null> {
    const file = this.file(key);
    try {
      const directory = await fs.lstat(this.directory);
      if (!directory.isDirectory() || directory.isSymbolicLink()) throw new Error("directory");
      const before = await fs.lstat(file);
      if (!before.isFile() || before.isSymbolicLink() || before.size > MAX_BYTES)
        throw new Error("bounds");
      const handle = await fs.open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      try {
        const stat = await handle.stat();
        if (
          !stat.isFile() ||
          stat.size > MAX_BYTES ||
          stat.ino !== before.ino ||
          stat.dev !== before.dev
        )
          throw new Error("changed");
        const buffer = Buffer.alloc(MAX_BYTES + 1);
        let size = 0;
        while (size < buffer.length) {
          const read = await handle.read(buffer, size, buffer.length - size, size);
          if (!read.bytesRead) break;
          size += read.bytesRead;
        }
        if (size > MAX_BYTES) throw new Error("bounds");
        return BotsAgentSetupReceiptSchema.parse(
          JSON.parse(buffer.subarray(0, size).toString("utf8")),
        );
      } finally {
        await handle.close();
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw new Error("SONG_AGENT_SETUP_UNAVAILABLE", { cause: error });
    }
  }
  /** Every readable receipt. One that cannot be read is left out, so it proves nothing. */
  async list(): Promise<BotsAgentSetupReceipt[]> {
    let names: string[];
    try {
      const directory = await fs.lstat(this.directory);
      if (!directory.isDirectory() || directory.isSymbolicLink()) throw new Error("directory");
      names = await fs.readdir(this.directory);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw new Error("SONG_AGENT_SETUP_UNAVAILABLE", { cause: error });
    }
    const receipts: BotsAgentSetupReceipt[] = [];
    for (const name of names) {
      const key = /^([a-f0-9]{64})\.json$/.exec(name)?.[1];
      if (!key) continue;
      const read = BotsAgentSetupReceiptSchema.safeParse(await this.load(key).catch(() => null));
      if (read.success && read.data.key === key) receipts.push(read.data);
    }
    return receipts;
  }
  async save(key: string, receipt: BotsAgentSetupReceipt) {
    const validated = BotsAgentSetupReceiptSchema.parse(receipt);
    if (validated.key !== key) throw new Error("SONG_AGENT_SETUP_INVALID");
    if (Buffer.byteLength(JSON.stringify(validated)) > MAX_BYTES)
      throw new Error("SONG_AGENT_SETUP_LIMIT");
    try {
      ensurePrivateDirectory(this.directory);
      await this.load(key);
      await writeJsonFileAtomic(this.file(key), validated);
    } catch {
      throw new Error("SONG_AGENT_SETUP_UNAVAILABLE");
    }
  }
}
