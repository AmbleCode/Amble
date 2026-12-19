import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, rename, rm } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  BotCapabilityPolicySchema,
  BotsRequestSchema,
  BotsResultSchema,
  type BotCapabilityPolicy,
  type BotsResult,
} from "@getpaseo/protocol/bots";

export interface BotCapabilityDefaultsPersistence {
  /** Null when nothing was ever saved. Throws when a saved file cannot be read. */
  load(): Promise<BotCapabilityPolicy | null>;
  save(policy: BotCapabilityPolicy, assertCurrent: () => void): Promise<void>;
}

const MAX_BYTES = 4096;
const FILE = "capability-defaults.json";
const FileSchema = z.strictObject({ version: z.literal(1), policy: BotCapabilityPolicySchema });

/** The Owner's Bots defaults on one computer, at `<home>/bot/bots/capability-defaults.json`. */
export class FileBotCapabilityDefaultsStore implements BotCapabilityDefaultsPersistence {
  constructor(private readonly directory: string) {}

  async load(): Promise<BotCapabilityPolicy | null> {
    const target = path.join(this.directory, FILE);
    let handle;
    try {
      const stat = await lstat(target);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_BYTES)
        throw new Error("BOTS_UNAVAILABLE");
      handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
    try {
      return FileSchema.parse(JSON.parse(await handle.readFile("utf8"))).policy;
    } finally {
      await handle.close();
    }
  }

  async save(policy: BotCapabilityPolicy, assertCurrent: () => void): Promise<void> {
    const bytes = JSON.stringify(FileSchema.parse({ version: 1, policy }));
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const temporary = path.join(this.directory, `.${randomUUID()}.tmp`);
    try {
      const handle = await open(temporary, "wx", 0o600);
      try {
        await handle.writeFile(bytes, "utf8");
        await handle.sync();
      } finally {
        await handle.close();
      }
      // A revoked request cannot publish staged bytes after an asynchronous disk write.
      assertCurrent();
      await rename(temporary, path.join(this.directory, FILE));
    } finally {
      await rm(temporary, { force: true });
    }
  }
}

class CapabilityDefaultsError extends Error {
  readonly code: "BOTS_DENIED" | "BOTS_INVALID" | "BOTS_UNAVAILABLE";
  constructor(code: CapabilityDefaultsError["code"]) {
    super(code);
    this.code = code;
  }
}

/**
 * The Owner-only service for the Bots defaults, which limit every Bot's own switches. Only the
 * `capability_defaults` and `set_capability_defaults` actions of `bot.bots.request` reach it. A
 * file that cannot be read is never treated as a choice.
 */
export class BotCapabilityDefaultsService {
  private tail: Promise<unknown> = Promise.resolve();
  constructor(
    private readonly persistence: BotCapabilityDefaultsPersistence,
    private readonly onChanged?: (
      previous: BotCapabilityPolicy | null,
      next: BotCapabilityPolicy,
    ) => void,
  ) {}

  /** The host's own read. Null until a device has sent the Owner's choice. */
  current(): Promise<BotCapabilityPolicy | null> {
    return this.persistence.load();
  }

  execute(
    access: { actor: string; current(): boolean } | null,
    input: unknown,
    signal?: AbortSignal,
  ): Promise<BotsResult> {
    const assertCurrent = () => {
      let allowed = false;
      try {
        allowed = !!access && access.actor === "owner" && !signal?.aborted && access.current();
      } catch {
        /* An unreadable live role is denied. */
      }
      if (!allowed) throw new CapabilityDefaultsError("BOTS_DENIED");
    };
    const run = this.tail.then(async (): Promise<BotsResult> => {
      assertCurrent();
      try {
        const parsed = BotsRequestSchema.safeParse(input);
        if (
          !parsed.success ||
          (parsed.data.action !== "capability_defaults" &&
            parsed.data.action !== "set_capability_defaults")
        )
          throw new CapabilityDefaultsError("BOTS_INVALID");
        const request = parsed.data;
        const saved = await this.persistence.load();
        assertCurrent();
        if (request.action === "capability_defaults")
          return BotsResultSchema.parse({ type: "capability_defaults", policy: saved });
        await this.persistence.save(request.policy, assertCurrent);
        this.onChanged?.(saved, request.policy);
        return BotsResultSchema.parse({ type: "capability_defaults", policy: request.policy });
      } catch (error) {
        if (error instanceof CapabilityDefaultsError) throw error;
        throw new CapabilityDefaultsError("BOTS_UNAVAILABLE");
      }
    });
    this.tail = run.catch(() => {});
    return run;
  }
}
