import { closeSync, lstatSync, openSync } from "node:fs";
import { createRequire } from "node:module";
import { isAbsolute, join } from "node:path";
import { limitsForTier } from "../../account-billing/entitlements/tier-limits.js";

/** Local dictation spends no hosted allowance; preserve the signed-out baseline. */
const FREE_VOICE = limitsForTier("free");
const MAX_SEGMENT_SAMPLES = FREE_VOICE.voiceMaxAudioSeconds * 24_000;
const DAILY_SAMPLES = 300 * 24_000;
const DAY_MS = 86_400_000;
interface Database {
  exec(sql: string): void;
  prepare(sql: string): {
    get(...values: unknown[]): Record<string, unknown> | undefined;
    run(...values: unknown[]): unknown;
  };
  close(): void;
}

/** One host-home ledger; clients never choose its location, day or charged duration. */
export class GuestVoiceLedger {
  private readonly database: Database;
  private readonly file: string;
  private readonly identity: { ino: number; dev: number };
  private closed = false;

  constructor(home: string) {
    let database: Database | undefined;
    try {
      if (!isAbsolute(home)) throw new Error();
      const directory = lstatSync(home);
      if (!directory.isDirectory() || directory.isSymbolicLink()) throw new Error();
      this.file = join(home, "guest-voice-usage.v1.sqlite");
      let created = false;
      try {
        closeSync(openSync(this.file, "wx", 0o600));
        created = true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
      const stat = lstatSync(this.file);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 1_048_576)
        throw new Error();
      this.identity = { ino: stat.ino, dev: stat.dev };
      const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as {
        DatabaseSync: new (file: string) => Database;
      };
      database = new DatabaseSync(this.file);
      database.exec(
        "PRAGMA journal_mode=DELETE; PRAGMA synchronous=EXTRA; PRAGMA busy_timeout=1000;",
      );
      if (created) {
        database.exec(
          `BEGIN IMMEDIATE; CREATE TABLE usage(id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL CHECK(version=1), day INTEGER NOT NULL, samples INTEGER NOT NULL CHECK(samples BETWEEN 0 AND ${DAILY_SAMPLES})); INSERT INTO usage VALUES(1,1,0,0); COMMIT;`,
        );
      }
      this.database = database;
      this.readRow();
    } catch {
      database?.close();
      // An empty/corrupt existing ledger is never silently initialized again.
      throw new Error("VOICE_UNAVAILABLE");
    }
  }

  private readRow() {
    const stat = lstatSync(this.file);
    if (
      this.closed ||
      !stat.isFile() ||
      stat.isSymbolicLink() ||
      stat.nlink !== 1 ||
      stat.ino !== this.identity.ino ||
      stat.dev !== this.identity.dev ||
      stat.size > 1_048_576
    )
      throw new Error("VOICE_UNAVAILABLE");
    const row = this.database.prepare("SELECT version,day,samples FROM usage WHERE id=1").get();
    if (
      row?.version !== 1 ||
      !Number.isSafeInteger(row.day) ||
      !Number.isSafeInteger(row.samples) ||
      Number(row.day) < 0 ||
      Number(row.samples) < 0 ||
      Number(row.samples) > DAILY_SAMPLES
    )
      throw new Error("VOICE_UNAVAILABLE");
    return { day: Number(row.day), samples: Number(row.samples) };
  }

  read(now: number) {
    return this.charge(0, now);
  }

  charge(samples: number, now: number) {
    let transaction = false;
    try {
      if (
        this.closed ||
        !Number.isSafeInteger(samples) ||
        samples < 0 ||
        samples > MAX_SEGMENT_SAMPLES ||
        !Number.isSafeInteger(now) ||
        now < 0
      )
        throw new Error("VOICE_REQUEST_INVALID");
      this.database.exec("BEGIN IMMEDIATE");
      transaction = true;
      const previous = this.readRow();
      const day = Math.floor(now / DAY_MS);
      // Clock rollback cannot reset or enlarge an already-issued day.
      if (day < previous.day) throw new Error("VOICE_UNAVAILABLE");
      const used = (day === previous.day ? previous.samples : 0) + samples;
      if (used > DAILY_SAMPLES) throw new Error("VOICE_QUOTA_EXHAUSTED");
      this.database.prepare("UPDATE usage SET day=?,samples=? WHERE id=1").run(day, used);
      this.database.exec("COMMIT");
      transaction = false;
      return {
        remainingMs: Math.floor((DAILY_SAMPLES - used) / 24),
        resetAt: new Date((day + 1) * DAY_MS).toISOString(),
      };
    } catch (error) {
      if (transaction) {
        try {
          this.database.exec("ROLLBACK");
        } catch {
          /* Remain denied. */
        }
      }
      // Speech errors must never carry host filesystem paths or SQLite internals.
      // eslint-disable-next-line preserve-caught-error
      throw new Error(
        error instanceof Error && error.message === "VOICE_QUOTA_EXHAUSTED"
          ? "VOICE_QUOTA_EXHAUSTED"
          : "VOICE_UNAVAILABLE",
      );
    }
  }

  close() {
    if (!this.closed) {
      this.closed = true;
      this.database.close();
    }
  }
}
