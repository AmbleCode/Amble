/**
 * Tokens by Bot and model, from this computer's usage history. The report follows
 * CopilotKit/OpenBot's usage page (MIT): totals split by input, cache and output, and a CSV file.
 */
import type { UsageHistorySummary } from "@getpaseo/protocol/usage-history";
import type { DotsData } from "../model";

export interface TokenTotals {
  /** All input, cache reads and writes included. */
  input: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
  costUsd: number;
  /** Requests whose model has no known price; their cost is not in `costUsd`. */
  unpriced: number;
  requests: number;
}

export interface BotModelUsage extends TokenTotals {
  date: string;
  botId: string;
  bot: string;
  provider: string;
  model: string;
}

const empty = (): TokenTotals => ({
  input: 0,
  cacheRead: 0,
  cacheWrite: 0,
  output: 0,
  costUsd: 0,
  unpriced: 0,
  requests: 0,
});

/**
 * One row per day, Bot, provider and model. A usage bucket belongs to the Bot whose chat used it,
 * or whose chat started the agent that did. Usage by other agents is left out.
 */
export function botUsageRows(
  summary: UsageHistorySummary,
  data: Pick<DotsData, "dots" | "chats">,
  serverId: string,
): BotModelUsage[] {
  const names = new Map(data.dots.map((dot) => [dot.id, dot.name]));
  const chats = new Map<string, string>();
  for (const chat of data.chats) {
    if (chat.serverId === serverId && chat.agentId && names.has(chat.dotId))
      chats.set(chat.agentId, chat.dotId);
  }
  const botOf = (agent: string | null | undefined): string | null => {
    let current = agent;
    for (let hops = 0; current && hops < 32; hops += 1) {
      const botId = chats.get(current);
      if (botId) return botId;
      current = summary.agents?.[current]?.parentId;
    }
    return null;
  };
  const rows = new Map<string, BotModelUsage>();
  for (const bucket of summary.buckets) {
    const botId = botOf(bucket.agent);
    if (!botId) continue;
    const date = bucket.bucket.slice(0, 10);
    const key = JSON.stringify([date, botId, bucket.provider, bucket.model]);
    let row = rows.get(key);
    if (!row) {
      row = {
        ...empty(),
        date,
        botId,
        bot: names.get(botId)!,
        provider: bucket.provider,
        model: bucket.model,
      };
      rows.set(key, row);
    }
    const { uncachedInputTokens, cachedInputTokens, cacheCreationTokens, outputTokens } =
      bucket.totals;
    row.input += uncachedInputTokens + cachedInputTokens + cacheCreationTokens;
    row.cacheRead += cachedInputTokens;
    row.cacheWrite += cacheCreationTokens;
    row.output += outputTokens;
    row.costUsd += bucket.costUsd;
    row.unpriced += bucket.unpricedRecords;
    row.requests += bucket.records;
  }
  return [...rows.values()].sort(
    (a, b) => a.date.localeCompare(b.date) || a.bot.localeCompare(b.bot),
  );
}

/** Adds rows that share a key, largest first. */
export function groupUsage(
  rows: readonly BotModelUsage[],
  keyOf: (row: BotModelUsage) => string,
): Array<TokenTotals & { key: string }> {
  const groups = new Map<string, TokenTotals & { key: string }>();
  for (const row of rows) {
    const key = keyOf(row);
    const group = groups.get(key) ?? { ...empty(), key };
    group.input += row.input;
    group.cacheRead += row.cacheRead;
    group.cacheWrite += row.cacheWrite;
    group.output += row.output;
    group.costUsd += row.costUsd;
    group.unpriced += row.unpriced;
    group.requests += row.requests;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.input + b.output - (a.input + a.output));
}

/** The estimate for a period, or null when nothing in it has a known price. */
export function estimatedCost(
  rows: readonly BotModelUsage[],
  from: string,
  to: string,
): number | null {
  let cost = 0;
  let priced = 0;
  for (const row of rows) {
    if (row.date < from || row.date > to) continue;
    cost += row.costUsd;
    priced += row.requests - row.unpriced;
  }
  return priced > 0 ? cost : null;
}

/** Quotes a cell, and keeps a spreadsheet from reading it as a formula. */
function cell(value: string | number): string {
  const text = String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function botUsageCsv(rows: readonly BotModelUsage[]): string {
  const header = [
    "date",
    "bot",
    "provider",
    "model",
    "input_tokens",
    "cache_read_tokens",
    "cache_write_tokens",
    "output_tokens",
    "estimated_cost_usd",
  ];
  const lines = rows.map((row) =>
    [
      row.date,
      row.bot,
      row.provider,
      row.model,
      row.input,
      row.cacheRead,
      row.cacheWrite,
      row.output,
      // Blank, not zero, when no price is known.
      row.requests > row.unpriced ? row.costUsd.toFixed(6) : "",
    ]
      .map(cell)
      .join(","),
  );
  return [header.map(cell).join(","), ...lines].join("\r\n");
}
