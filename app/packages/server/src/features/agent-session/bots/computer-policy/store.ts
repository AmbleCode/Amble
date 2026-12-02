import { randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseComputerPolicy, type ComputerPolicy } from "./evaluator.js";

export class ComputerPolicyStoreError extends Error {
  constructor(readonly code: "SONG_COMPUTER_POLICY_UNAVAILABLE" | "SONG_COMPUTER_POLICY_CONFLICT") {
    super(code);
    this.name = "ComputerPolicyStoreError";
  }
}

export interface ComputerPolicyStore {
  /** Null when the bot has no policy. Throws when the stored policy cannot be trusted. */
  get(agentId: string): Promise<ComputerPolicy | null>;
  /**
   * Replaces the bot's policy and returns it with the next revision. `expectedRevision` makes a
   * concurrent edit fail with SONG_COMPUTER_POLICY_CONFLICT instead of silently winning.
   */
  set(
    agentId: string,
    policy: Omit<ComputerPolicy, "revision">,
    expectedRevision?: number,
  ): Promise<ComputerPolicy>;
}

const MAX_BOTS = 512;
const MAX_BYTES = 4 * 1024 * 1024;
const unavailable = () => new ComputerPolicyStoreError("SONG_COMPUTER_POLICY_UNAVAILABLE");

/**
 * Host-private policy file, `<directory>/policies.json`. COMPAT(botComputerPolicy): added in
 * 0.2.0. A corrupt file is never read as "no policies": reads reject so enforcement fails closed.
 */
export class FileComputerPolicyStore implements ComputerPolicyStore {
  private tail: Promise<unknown> = Promise.resolve();
  constructor(private readonly directory: string) {}
  private get file() {
    return path.join(this.directory, "policies.json");
  }
  private serial<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.tail.then(operation);
    this.tail = next.catch(() => undefined);
    return next;
  }
  private async load(): Promise<Record<string, ComputerPolicy>> {
    let text: string;
    try {
      const stat = await lstat(this.file);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_BYTES) throw unavailable();
      text = await readFile(this.file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return {};
      throw unavailable();
    }
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      throw unavailable();
    }
    const policies = (raw as { version?: unknown; policies?: unknown } | null)?.policies;
    if (
      !raw ||
      (raw as { version?: unknown }).version !== 1 ||
      !policies ||
      typeof policies !== "object" ||
      Array.isArray(policies)
    )
      throw unavailable();
    const result: Record<string, ComputerPolicy> = {};
    for (const [agentId, value] of Object.entries(policies)) {
      const parsed = parseComputerPolicy(value);
      if (!parsed) throw unavailable();
      result[agentId] = parsed;
    }
    return result;
  }
  async get(agentId: string) {
    return this.serial(async () => (await this.load())[agentId] ?? null);
  }
  async set(
    agentId: string,
    policy: Omit<ComputerPolicy, "revision">,
    expectedRevision?: number,
  ): Promise<ComputerPolicy> {
    return this.serial(async () => {
      const all = await this.load();
      const previous = all[agentId];
      if (expectedRevision !== undefined && (previous?.revision ?? 0) !== expectedRevision)
        throw new ComputerPolicyStoreError("SONG_COMPUTER_POLICY_CONFLICT");
      if (!previous && Object.keys(all).length >= MAX_BOTS) throw unavailable();
      const next = parseComputerPolicy({ ...policy, revision: (previous?.revision ?? 0) + 1 });
      if (!next) throw unavailable();
      const document = JSON.stringify({ version: 1, policies: { ...all, [agentId]: next } });
      await mkdir(this.directory, { recursive: true, mode: 0o700 });
      const temporary = path.join(this.directory, `.policies-${randomUUID()}.tmp`);
      try {
        await writeFile(temporary, document, { mode: 0o600, flag: "wx" });
        await rename(temporary, this.file);
      } catch {
        await rm(temporary, { force: true }).catch(() => undefined);
        throw unavailable();
      }
      return next;
    });
  }
}
