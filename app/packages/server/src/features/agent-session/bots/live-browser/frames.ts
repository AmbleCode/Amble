import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { LIVE_FRAME_MAX_BYTES, type LiveFrame } from "./contracts.js";

export const LIVE_FRAME_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
/** Per bot, enforced on every write, so one busy bot cannot evict another's history. */
export const LIVE_FRAME_MAX_FILES_PER_BOT = 200;
export const LIVE_FRAME_MAX_BYTES_PER_BOT = 64 * 1024 * 1024;
/** Across all bots, enforced on write from a running total. */
export const LIVE_FRAME_MAX_BYTES_TOTAL = 512 * 1024 * 1024;
/** A tool call's frame is matched by time, so a stale frame is never shown for a later action. */
export const LIVE_FRAME_MATCH_MS = 60_000;
const META_FILE = "meta.json";

interface StoredFrame {
  at: number;
  botId: string;
  frame: LiveFrame;
}

export interface LiveFrameStore {
  save(botId: string, frame: LiveFrame): Promise<void>;
  nearest(botId: string, atMs: number): Promise<LiveFrame | null>;
  /** Removes every stored frame of a bot (bot removed). */
  deleteBot(botId: string): Promise<void>;
  /** Bot ids that have stored frames, for removal sweeps. */
  botIds(): Promise<string[]>;
}

interface Entry {
  file: string;
  at: number;
  size: number;
}

/** Owner-readable files (0600), bounded by size, age and count per bot and in total. */
export class FileLiveFrameStore implements LiveFrameStore {
  private chain: Promise<unknown> = Promise.resolve();
  private totalBytes: number | null = null;

  constructor(
    private readonly directory: string,
    private readonly now: () => number = Date.now,
  ) {}

  save(botId: string, frame: LiveFrame): Promise<void> {
    const decoded = Math.floor((frame.dataBase64.length * 3) / 4);
    if (decoded > LIVE_FRAME_MAX_BYTES) return Promise.resolve();
    return this.serial(async () => {
      const at = this.now();
      const dir = this.botDir(botId);
      await fs.mkdir(dir, { recursive: true, mode: 0o700 });
      await fs
        .writeFile(path.join(dir, META_FILE), JSON.stringify({ botId }), { mode: 0o600 })
        .catch(() => undefined);
      const file = path.join(dir, `${at}-${Math.random().toString(36).slice(2, 8)}.json`);
      const temp = `${file}.tmp`;
      const body = JSON.stringify({ at, botId, frame } satisfies StoredFrame);
      await fs.writeFile(temp, body, { mode: 0o600 });
      await fs.rename(temp, file);
      if (this.totalBytes !== null) this.totalBytes += Buffer.byteLength(body);
      await this.enforceBot(dir, at);
      await this.enforceTotal(at);
    });
  }

  nearest(botId: string, atMs: number): Promise<LiveFrame | null> {
    return this.serial(async () => {
      let best: Entry | null = null;
      for (const entry of await this.entries(this.botDir(botId))) {
        if (entry.at > atMs + 5000 || atMs - entry.at > LIVE_FRAME_MATCH_MS) continue;
        if (this.now() - entry.at > LIVE_FRAME_RETENTION_MS) continue;
        if (!best || Math.abs(entry.at - atMs) < Math.abs(best.at - atMs)) best = entry;
      }
      if (!best) return null;
      try {
        const parsed = JSON.parse(await fs.readFile(best.file, "utf8")) as StoredFrame;
        return parsed.botId === botId ? parsed.frame : null;
      } catch {
        return null;
      }
    });
  }

  deleteBot(botId: string): Promise<void> {
    return this.serial(async () => {
      await fs.rm(this.botDir(botId), { recursive: true, force: true });
      this.totalBytes = null;
    });
  }

  botIds(): Promise<string[]> {
    return this.serial(async () => {
      const ids: string[] = [];
      let dirs: string[] = [];
      try {
        dirs = await fs.readdir(this.directory);
      } catch {
        return ids;
      }
      for (const dir of dirs) {
        try {
          const meta = JSON.parse(
            await fs.readFile(path.join(this.directory, dir, META_FILE), "utf8"),
          );
          if (typeof meta?.botId === "string") ids.push(meta.botId);
        } catch {
          // A directory without readable meta is removed by the total sweep when it ages out.
        }
      }
      return ids;
    });
  }

  private botDir(botId: string): string {
    return path.join(this.directory, createHash("sha256").update(botId).digest("hex").slice(0, 32));
  }

  private serial<T>(run: () => Promise<T>): Promise<T> {
    const next = this.chain.then(run);
    this.chain = next.catch(() => undefined);
    return next;
  }

  private async entries(dir: string): Promise<Entry[]> {
    let names: string[];
    try {
      names = await fs.readdir(dir);
    } catch {
      return [];
    }
    const out: Entry[] = [];
    for (const name of names) {
      const at = Number.parseInt(name, 10);
      if (!name.endsWith(".json") || name === META_FILE || !Number.isFinite(at)) continue;
      const file = path.join(dir, name);
      try {
        out.push({ file, at, size: (await fs.stat(file)).size });
      } catch {
        // Removed concurrently.
      }
    }
    return out.sort((a, b) => a.at - b.at);
  }

  private async enforceBot(dir: string, now: number): Promise<void> {
    const entries = await this.entries(dir);
    let bytes = entries.reduce((sum, e) => sum + e.size, 0);
    let count = entries.length;
    for (const entry of entries) {
      const expired = now - entry.at > LIVE_FRAME_RETENTION_MS;
      if (
        !expired &&
        count <= LIVE_FRAME_MAX_FILES_PER_BOT &&
        bytes <= LIVE_FRAME_MAX_BYTES_PER_BOT
      )
        break;
      await fs.rm(entry.file, { force: true }).catch(() => undefined);
      if (this.totalBytes !== null) this.totalBytes -= entry.size;
      bytes -= entry.size;
      count -= 1;
    }
  }

  private async enforceTotal(now: number): Promise<void> {
    if (this.totalBytes === null) {
      let total = 0;
      for (const dir of await this.botDirs())
        for (const e of await this.entries(dir)) total += e.size;
      this.totalBytes = total;
    }
    if (this.totalBytes <= LIVE_FRAME_MAX_BYTES_TOTAL) return;
    const all: Entry[] = [];
    for (const dir of await this.botDirs()) all.push(...(await this.entries(dir)));
    all.sort((a, b) => a.at - b.at);
    for (const entry of all) {
      if (
        this.totalBytes <= LIVE_FRAME_MAX_BYTES_TOTAL &&
        now - entry.at <= LIVE_FRAME_RETENTION_MS
      )
        break;
      await fs.rm(entry.file, { force: true }).catch(() => undefined);
      this.totalBytes -= entry.size;
    }
  }

  private async botDirs(): Promise<string[]> {
    try {
      return (await fs.readdir(this.directory)).map((name) => path.join(this.directory, name));
    } catch {
      return [];
    }
  }
}

export interface LiveFrameRecorderPorts {
  store: LiveFrameStore;
  /** Must throw (SONG_LIVE_PAUSED) rather than return pixels while a secret field is focused. */
  capture(botId: string): Promise<LiveFrame>;
  /** True while a person holds control, recovery is pending, or capture cannot be secret-safe. */
  captureBlocked(botId: string): boolean;
  log?(entry: Record<string, unknown>): void;
}

/** Stores one frame after a bot browser action. Failure never affects the action. */
export function createLiveFrameRecorder(ports: LiveFrameRecorderPorts) {
  return async (botId: string): Promise<void> => {
    try {
      if (ports.captureBlocked(botId)) return;
      const frame = await ports.capture(botId);
      // A person may have taken control while the screenshot was in flight.
      if (ports.captureBlocked(botId)) return;
      await ports.store.save(botId, frame);
    } catch {
      ports.log?.({ code: "SONG_LIVE_FRAME_NOT_STORED", botId });
    }
  };
}
