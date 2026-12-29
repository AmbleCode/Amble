import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * This computer's switch: may its Bots be taken over from another device? Kept by the computer,
 * changed only through the Owner's live-browser request (no agent tool or command reaches it), and on
 * until the Owner turns it off. A saved file that cannot be read counts as off.
 */
export class TakeoverAccess {
  private current: Promise<boolean> | null = null;

  constructor(private readonly file: string) {}

  allowed(): Promise<boolean> {
    this.current ??= this.load();
    return this.current;
  }

  async set(allowed: boolean): Promise<void> {
    await fs.mkdir(path.dirname(this.file), { recursive: true, mode: 0o700 });
    const temp = `${this.file}.tmp`;
    await fs.writeFile(temp, JSON.stringify({ allowRemoteTakeover: allowed }), { mode: 0o600 });
    await fs.rename(temp, this.file);
    this.current = Promise.resolve(allowed);
  }

  private async load(): Promise<boolean> {
    try {
      const saved: unknown = JSON.parse(await fs.readFile(this.file, "utf8"));
      return (saved as { allowRemoteTakeover?: unknown } | null)?.allowRemoteTakeover === true;
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === "ENOENT";
    }
  }
}
