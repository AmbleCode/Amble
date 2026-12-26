// When a person last did something on this computer, for the Chief of Staff's away break. The
// 14 days are adapted from OpenBot (CopilotKit/OpenBot), MIT, Copyright (c) 2026 CopilotKit.
import { readFile } from "node:fs/promises";
import { writeFileAtomic } from "../../../../server/atomic-file.js";

const AWAY_AFTER_MS = 14 * 24 * 60 * 60_000;
/** The file is rewritten at most this often; the break is measured in days. */
const WRITE_EVERY_MS = 60 * 60_000;

export class PersonPresence {
  private last: number | null = null;
  private written = 0;

  constructor(
    private readonly file: string,
    private readonly now: () => Date,
  ) {}

  /** A person sent, approved or scheduled something. */
  async note(): Promise<void> {
    const at = this.now().getTime();
    this.last = at;
    if (at - this.written < WRITE_EVERY_MS) return;
    this.written = at;
    await writeFileAtomic(this.file, JSON.stringify({ at }));
  }

  /** True after 14 days without a person. With no record yet, the count starts now. */
  async away(): Promise<boolean> {
    this.last ??= await this.read();
    if (this.last === null) {
      await this.note();
      return false;
    }
    return this.now().getTime() - this.last >= AWAY_AFTER_MS;
  }

  private async read(): Promise<number | null> {
    try {
      const { at } = JSON.parse(await readFile(this.file, "utf8")) as { at?: unknown };
      return typeof at === "number" && Number.isFinite(at) ? at : null;
    } catch {
      return null;
    }
  }
}
