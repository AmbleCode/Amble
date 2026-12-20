import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  BOT_COST_HISTORY_DEFAULT_DAYS,
  BOT_COST_HISTORY_RETENTION_DAYS,
  type BotCostDay,
  type BotCostHistory,
} from "@getpaseo/protocol/bot-cost-history";

const DateKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const BotCostRecordSchema = z.strictObject({
  version: z.literal(1),
  botId: z.string().min(1).max(120),
  days: z.array(
    z.strictObject({
      date: DateKeySchema,
      replies: z.number().int().nonnegative(),
      priced: z.number().int().nonnegative(),
      costUsd: z.number().nonnegative().nullable(),
    }),
  ),
});
type BotCostRecord = z.infer<typeof BotCostRecordSchema>;

export interface BotCostHistoryStore {
  /** Adds one finished reply for a Bot to its local calendar day total. */
  record(input: { botId: string; at: string; costUsd: number | null }): Promise<void>;
  /** Returns only retained days within the requested window, oldest first. */
  read(botId: string, options?: { days?: number; today?: string }): Promise<BotCostHistory>;
  /** Removes every retained total for a deleted Bot. */
  remove(botId: string): Promise<void>;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** A local calendar day key (`YYYY-MM-DD`) for an ISO timestamp or Date. */
export function localDayKey(at: string | Date): string {
  const date = typeof at === "string" ? new Date(at) : at;
  if (Number.isNaN(date.getTime())) return "";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDayKey(key: string): number {
  const [year, month, day] = key.split("-").map(Number);
  return Date.UTC(year!, month! - 1, day!);
}

function formatDayKey(epochMs: number): string {
  const date = new Date(epochMs);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Calendar-day arithmetic on date keys, independent of DST. */
export function addDays(key: string, days: number): string {
  return formatDayKey(parseDayKey(key) + days * DAY_MS);
}

export function pruneBotCostDays(days: readonly BotCostDay[], today: string): BotCostDay[] {
  const start = addDays(today, -(BOT_COST_HISTORY_RETENTION_DAYS - 1));
  return days
    .filter((day) => day.date >= start && day.date <= today)
    .sort((left, right) => left.date.localeCompare(right.date))
    .slice(-BOT_COST_HISTORY_RETENTION_DAYS);
}

export function addBotCostReply(
  days: readonly BotCostDay[],
  input: { date: string; costUsd: number | null },
): BotCostDay[] {
  const byDate = new Map(days.map((day) => [day.date, { ...day }]));
  const current = byDate.get(input.date) ?? {
    date: input.date,
    replies: 0,
    priced: 0,
    costUsd: null,
  };
  current.replies += 1;
  if (input.costUsd !== null && Number.isFinite(input.costUsd) && input.costUsd >= 0) {
    current.priced += 1;
    current.costUsd = Math.round(((current.costUsd ?? 0) + input.costUsd) * 1e6) / 1e6;
  }
  byDate.set(input.date, current);
  return pruneBotCostDays([...byDate.values()], input.date);
}

export function summarizeBotCostHistory(
  days: readonly BotCostDay[],
  options: { days?: number; today?: string } = {},
): BotCostDay[] {
  const requested = Math.min(
    BOT_COST_HISTORY_RETENTION_DAYS,
    Math.max(1, options.days ?? BOT_COST_HISTORY_DEFAULT_DAYS),
  );
  const today = options.today ?? localDayKey(new Date());
  if (!DateKeySchema.safeParse(today).success) return [];
  const start = addDays(today, -(requested - 1));
  return pruneBotCostDays(days, today).filter((day) => day.date >= start);
}

export function createBotCostHistoryStore(directory: string): BotCostHistoryStore {
  const fileFor = (botId: string) => {
    const digest = createHash("sha256").update(botId).digest("hex");
    return path.join(directory, `${digest}.json`);
  };
  let writes: Promise<void> = Promise.resolve();

  async function load(botId: string): Promise<BotCostRecord | null> {
    let text: string;
    try {
      text = await readFile(fileFor(botId), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
    try {
      const parsed = BotCostRecordSchema.safeParse(JSON.parse(text));
      if (!parsed.success || parsed.data.botId !== botId) return null;
      return parsed.data;
    } catch {
      // A damaged ledger starts over instead of blocking every later reply.
      return null;
    }
  }

  async function persist(record: BotCostRecord): Promise<void> {
    await mkdir(directory, { recursive: true });
    const target = fileFor(record.botId);
    const temporary = `${target}.${process.pid}.tmp`;
    await writeFile(temporary, JSON.stringify(record), "utf8");
    await rename(temporary, target);
  }

  function queued(work: () => Promise<void>): Promise<void> {
    const run = writes.then(work);
    writes = run.catch(() => undefined);
    return run;
  }

  return {
    record(input) {
      return queued(async () => {
        const date = localDayKey(input.at);
        if (!date) return;
        const existing = await load(input.botId);
        const days = addBotCostReply(existing?.days ?? [], { date, costUsd: input.costUsd });
        await persist({ version: 1, botId: input.botId, days });
      });
    },
    async read(botId, options = {}) {
      await writes;
      const record = await load(botId);
      return {
        botId,
        days: summarizeBotCostHistory(record?.days ?? [], {
          days: options.days,
          today: options.today,
        }),
      };
    },
    remove(botId) {
      return queued(async () => {
        await rm(fileFor(botId), { force: true });
      });
    },
  };
}
