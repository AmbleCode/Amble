import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { BotAskKindSchema, type BotAskKind } from "@getpaseo/protocol/bot-connections";
import { z } from "zod";
import { BotsConnectionsError } from "./contracts.js";

/**
 * ADR-0360: the Owner's restrictions on top of the Bot connection grants for one computer. It only
 * narrows: "ask every time" and a blocked connection. Off and on stay where they already live (the
 * computer and Bot switches in the connections state), so nothing here can grant a connection.
 *
 * Strict on purpose: a file this build cannot read in full is never treated as "no restrictions".
 */
export const BotsAccessPolicySchema = z.strictObject({
  version: z.literal(1),
  revision: z.number().int().safe().nonnegative(),
  /** Every Bot's connection use waits for the Owner. */
  askEveryTime: z.boolean(),
  /** Connection names no Bot may use. */
  blockedServers: z.array(z.string().min(1).max(100)).max(128),
  /** Bots whose connection use waits for the Owner, whatever the computer setting says. */
  askBots: z.array(z.string().min(1).max(120)).max(128),
  /**
   * ADR-0444: kinds of action that wait for the Owner every time, over any saved answer or tool
   * setting. Written only when not empty, so an older build still reads a file without it.
   */
  askKinds: z.array(BotAskKindSchema).max(4).optional(),
});
export type BotsAccessPolicy = z.infer<typeof BotsAccessPolicySchema>;

export interface BotsAccessPolicyPersistence {
  /** Null when nothing was ever saved. Throws when the stored value cannot be trusted. */
  load(ownerId: string): Promise<unknown | null>;
  save(ownerId: string, policy: BotsAccessPolicy): Promise<void>;
}

export const defaultBotsAccessPolicy = (): BotsAccessPolicy => ({
  version: 1,
  revision: 0,
  askEveryTime: false,
  blockedServers: [],
  askBots: [],
});

/**
 * Kinds with no switch of their own (`pay`, `share`, `credential_change`) already always ask, so
 * nothing here applies to them.
 */
export const botsAccessAsksKind = (policy: BotsAccessPolicy, kind: string) =>
  policy.askKinds?.includes(kind as BotAskKind) ?? false;

export const botsAccessAsks = (policy: BotsAccessPolicy, dotId: string, kind?: string) =>
  policy.askEveryTime ||
  policy.askBots.includes(dotId) ||
  (kind !== undefined && botsAccessAsksKind(policy, kind));

const MAX_BYTES = 256 * 1024;
const unavailable = () => new BotsConnectionsError("BOT_CONNECTIONS_UNAVAILABLE");

/** `<directory>/<owner digest>.json`, atomic temp and rename, 0600, symlink refusing. */
export class FileBotsAccessPolicyPersistence implements BotsAccessPolicyPersistence {
  constructor(private readonly directory: string) {}
  private file(ownerId: string) {
    return path.join(this.directory, `${createHash("sha256").update(ownerId).digest("hex")}.json`);
  }
  async load(ownerId: string): Promise<unknown | null> {
    const file = this.file(ownerId);
    try {
      const stat = await lstat(file);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_BYTES) throw unavailable();
      return JSON.parse(await readFile(file, "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return null;
      throw unavailable();
    }
  }
  async save(ownerId: string, policy: BotsAccessPolicy): Promise<void> {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const temporary = path.join(this.directory, `.${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, JSON.stringify(policy), { mode: 0o600, flag: "wx" });
      await rename(temporary, this.file(ownerId));
    } finally {
      await rm(temporary, { force: true });
    }
  }
}
