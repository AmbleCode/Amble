import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

import { writePrivateFileAtomic } from "../private-files.js";

/**
 * Which installed plugins the computer's owner lets read connected accounts. It lives beside
 * config.json because that file rejects unknown keys, and an older host must still start after
 * a downgrade.
 */
const GRANTS_FILE = "plugin-connected-accounts.json";
const GrantsSchema = z.object({ version: z.literal(1), allowed: z.array(z.string()) });

export class ConnectedAccountGrants {
  private allowed = new Set<string>();
  private loading: Promise<void> | undefined;
  private writing = Promise.resolve();

  constructor(private readonly home: string | undefined) {}

  /** A missing or unreadable file allows nothing. */
  load(): Promise<void> {
    this.loading ??= this.read();
    return this.loading;
  }

  has(pluginId: string): boolean {
    return this.allowed.has(pluginId);
  }

  async set(pluginId: string, allowed: boolean): Promise<void> {
    await this.load();
    if (this.allowed.has(pluginId) === allowed) return;
    const home = this.home;
    if (!home) throw new Error("Connected account access cannot be saved on this host");
    if (allowed) this.allowed.add(pluginId);
    else this.allowed.delete(pluginId);
    const write = () =>
      writePrivateFileAtomic(
        path.join(home, GRANTS_FILE),
        `${JSON.stringify({ version: 1, allowed: [...this.allowed].sort() })}\n`,
      );
    const result = this.writing.then(write, write);
    this.writing = result.then(
      () => undefined,
      () => undefined,
    );
    await result;
  }

  private async read(): Promise<void> {
    if (!this.home) return;
    try {
      const saved = GrantsSchema.parse(
        JSON.parse(await readFile(path.join(this.home, GRANTS_FILE), "utf8")),
      );
      this.allowed = new Set(saved.allowed);
    } catch {
      this.allowed = new Set();
    }
  }
}
