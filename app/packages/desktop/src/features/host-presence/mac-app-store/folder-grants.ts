import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseFolderBookmarks, type FolderBookmark } from "@getpaseo/server/host-distribution";

/** Main owns the grant lifetime and persistence; helpers must consume their own grants. */
export class PersistentFolderGrants {
  private readonly held = new Map<string, { bookmark: string; stop: () => void }>();
  private serial: Promise<void> = Promise.resolve();
  private disposed = false;
  constructor(
    private readonly ports: {
      home: string;
      startAccessing(bookmark: string): () => void;
      onUnavailable(): void;
    },
  ) {}

  private get file(): string {
    return path.join(this.ports.home, "mas-folder-bookmarks.json");
  }

  async restore(): Promise<void> {
    let data: unknown;
    try {
      data = JSON.parse(await readFile(this.file, "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      this.ports.onUnavailable();
      return;
    }
    let entries: FolderBookmark[];
    try {
      entries = parseFolderBookmarks(data);
    } catch {
      this.ports.onUnavailable();
      return;
    }
    for (const entry of entries) {
      try {
        this.hold(entry);
      } catch {
        this.ports.onUnavailable();
      }
    }
  }

  save(entries: readonly FolderBookmark[]): Promise<void> {
    const run = this.serial.then(async () => {
      if (this.disposed) throw new Error("MAC_APP_STORE_BOOKMARKS_CLOSED");
      parseFolderBookmarks({ schemaVersion: 1, folders: entries });
      const acquired: Array<{ path: string; bookmark: string; stop: () => void }> = [];
      const next = new Map(this.held);
      try {
        for (const entry of entries) {
          if (next.get(entry.path)?.bookmark === entry.bookmark) continue;
          const held = {
            path: entry.path,
            bookmark: entry.bookmark,
            stop: this.ports.startAccessing(entry.bookmark),
          };
          acquired.push(held);
          next.set(entry.path, held);
        }
        const folders = [...next].map(([folder, value]) => ({
          path: folder,
          bookmark: value.bookmark,
        }));
        parseFolderBookmarks({ schemaVersion: 1, folders });
        await mkdir(this.ports.home, { recursive: true });
        const temporary = `${this.file}.${process.pid}.tmp`;
        await writeFile(temporary, JSON.stringify({ schemaVersion: 1, folders }), { mode: 0o600 });
        await rename(temporary, this.file);
        for (const [folder, old] of this.held) if (old !== next.get(folder)) old.stop();
        this.held.clear();
        for (const [folder, held] of next) this.held.set(folder, held);
        return undefined;
      } catch (error) {
        for (const held of acquired) held.stop();
        throw error;
      }
    });
    this.serial = run.catch(() => {});
    return run;
  }

  private hold(entry: FolderBookmark): void {
    if (this.disposed) throw new Error("MAC_APP_STORE_BOOKMARKS_CLOSED");
    if (this.held.get(entry.path)?.bookmark === entry.bookmark) return;
    const stop = this.ports.startAccessing(entry.bookmark);
    this.held.get(entry.path)?.stop();
    this.held.set(entry.path, { bookmark: entry.bookmark, stop });
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    await this.serial;
    for (const value of this.held.values()) value.stop();
    this.held.clear();
  }
}
