import { constants, promises as fs } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { writeJsonFileAtomic } from "../../../../server/atomic-file.js";
import { ensurePrivateDirectory } from "../../../../server/private-files.js";
import { FileBotsAgentSetupPersistence } from "./persistence.js";
import { BotsAgentSetupService, type BotsAgentSetupReceipt } from "./setup.js";

/** The runtime's enrollment ceiling. */
const MAX_BOTS = 2048;
const MAX_BYTES = 2 * 1024 * 1024;
const id = z.string().min(1).max(120);
const RecordSchema = z.strictObject({
  version: z.literal(1),
  bots: z.array(z.strictObject({ agentId: id, dotId: id })).max(MAX_BOTS),
});

export type PublishedBotsDiagnostic =
  | "SONG_PUBLISHED_BOTS_UNAVAILABLE"
  | "SONG_PUBLISHED_BOTS_LIMIT";

/** The Bot each setup receipt proves this computer gave a conversation, newest first. */
function fromReceipts(receipts: readonly BotsAgentSetupReceipt[]): Map<string, string> {
  const proven = receipts
    .filter((receipt) => receipt.postCreate === "enrolled" || receipt.postCreate === "published")
    .sort((a, b) => b.descriptor.createdAt - a.descriptor.createdAt);
  const bots = new Map<string, string>();
  for (const { agentId, descriptor } of proven)
    if (agentId && bots.size < MAX_BOTS) bots.set(agentId, descriptor.dotId);
  return bots;
}

/**
 * Host-private record of the conversations this computer's own `create_bot` gave a Bot identity.
 * Labels, the Bots document and enrollment can all be reached by a conversation that only claims
 * to be a Bot, so none of them is evidence. A missing or unreadable record proves nothing, and
 * its bytes are never replaced.
 */
class PublishedBotsStore {
  private tail: Promise<void> = Promise.resolve();
  constructor(
    private readonly file: string,
    private readonly receipts: () => Promise<readonly BotsAgentSetupReceipt[]>,
    private readonly diagnose: (code: PublishedBotsDiagnostic) => void,
  ) {}

  /** Builds the record from setup receipts on a computer that has none. Later starts keep it. */
  initialize(): Promise<void> {
    return this.serial(async () => {
      if (!(await this.read())) await this.write(fromReceipts(await this.receipts()));
    });
  }

  /** Never rejects: a Bot that cannot be recorded still works, it only cannot ring. */
  record(agentId: string, dotId: string): Promise<void> {
    return this.serial(async () => {
      const bots = (await this.read()) ?? fromReceipts(await this.receipts());
      bots.set(agentId, dotId);
      if (bots.size > MAX_BOTS) return this.diagnose("SONG_PUBLISHED_BOTS_LIMIT");
      await this.write(bots);
    });
  }

  async dotIdOf(agentId: string): Promise<string | null> {
    try {
      return (await this.read())?.get(agentId) ?? null;
    } catch {
      this.diagnose("SONG_PUBLISHED_BOTS_UNAVAILABLE");
      return null;
    }
  }

  private serial(task: () => Promise<void>): Promise<void> {
    this.tail = this.tail.then(task).catch(() => this.diagnose("SONG_PUBLISHED_BOTS_UNAVAILABLE"));
    return this.tail;
  }

  private async read(): Promise<Map<string, string> | null> {
    try {
      const directory = await fs.lstat(path.dirname(this.file));
      if (!directory.isDirectory() || directory.isSymbolicLink()) throw new Error("directory");
      const before = await fs.lstat(this.file);
      if (!before.isFile() || before.isSymbolicLink() || before.size > MAX_BYTES)
        throw new Error("bounds");
      const handle = await fs.open(this.file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      try {
        const stat = await handle.stat();
        if (!stat.isFile() || stat.size > MAX_BYTES) throw new Error("changed");
        const saved = RecordSchema.parse(JSON.parse(await handle.readFile("utf8")));
        return new Map(saved.bots.map((bot) => [bot.agentId, bot.dotId]));
      } finally {
        await handle.close();
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  private async write(bots: Map<string, string>): Promise<void> {
    const value = RecordSchema.parse({
      version: 1,
      bots: [...bots].map(([agentId, dotId]) => ({ agentId, dotId })),
    });
    const directory = path.dirname(this.file);
    ensurePrivateDirectory(directory);
    const stat = await fs.lstat(directory);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("directory");
    await writeJsonFileAtomic(this.file, value);
  }
}

/** `create_bot` setup together with the record it leaves, which call requests check. */
export async function createBotsAgentSetups(
  paseoHome: string,
  diagnose: (code: PublishedBotsDiagnostic) => void,
) {
  const receipts = new FileBotsAgentSetupPersistence(path.join(paseoHome, "song", "agent-setups"));
  const published = new PublishedBotsStore(
    path.join(paseoHome, "song", "published-bots.json"),
    () => receipts.list(),
    diagnose,
  );
  await published.initialize();
  return {
    setups: new BotsAgentSetupService(receipts, Date.now, (agentId, dotId) =>
      published.record(agentId, dotId),
    ),
    publishedDotId: (agentId: string) => published.dotIdOf(agentId),
  };
}
