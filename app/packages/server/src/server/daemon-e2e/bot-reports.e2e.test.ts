import { writeFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { expect, test, vi } from "vitest";
import type { BotKnowledgeResult } from "@getpaseo/protocol/bot-knowledge";
import {
  createDaemonTestContext,
  type DaemonTestContext,
} from "../test-utils/daemon-test-context.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";
import { createTestAgentClients } from "../test-utils/fake-agent-client.js";

type Result<T extends BotKnowledgeResult["type"]> = Extract<BotKnowledgeResult, { type: T }>;

async function toolCaller(ctx: DaemonTestContext, agentId: string) {
  const client = new Client({ name: "bot-reports", version: "0" });
  await client.connect(
    new StreamableHTTPClientTransport(
      new URL(`http://127.0.0.1:${ctx.daemon.port}/_internal/mcp/agents?callerAgentId=${agentId}`),
      { requestInit: { headers: { Authorization: ctx.daemon.mcpAuthorization(agentId) } } },
    ),
  );
  return {
    close: () => client.close(),
    feeds: async (args: Record<string, unknown>) => {
      const result = await client.callTool({ name: "bot_feeds", arguments: args });
      return {
        refused: result.isError === true,
        value: result.structuredContent as unknown as Record<string, never>,
      };
    },
  };
}

/**
 * The Reports inbox through a real daemon: a Bot's chat and a scheduled run file reports with
 * bot_feeds, the app's own requests read and mark them, and all of it survives a restart.
 */
test("reports filed by a Bot and a schedule reach the inbox and survive a restart", async () => {
  const home = await createTempDir("bot-reports-home-", { cleanup: "manual" });
  const work = await createTempDir("bot-reports-work-", { cleanup: "manual" });
  let duringTurn: ((prompt: string) => Promise<void>) | undefined;
  const start = () =>
    createDaemonTestContext({
      mcpEnabled: true,
      paseoHomeRoot: home,
      cleanup: false,
      agentClients: createTestAgentClients({
        beforeTurnComplete: async (prompt) => duringTurn?.(JSON.stringify(prompt)),
      }),
    });
  let ctx = await start();
  try {
    const owner = async <T extends BotKnowledgeResult["type"]>(
      request: Parameters<DaemonTestContext["client"]["botKnowledge"]>[0],
    ) => (await ctx.client.botKnowledge(request)) as Result<T>;

    expect((await owner<"report-feeds">({ action: "report_feeds" })).feeds).toEqual([]);
    const made = await owner<"report-feed">({ action: "report_create_feed", name: "Backups" });

    const agent = await ctx.client.createAgent({ provider: "codex", cwd: work });
    const bot = await toolCaller(ctx, agent.id);
    const posted = await bot.feeds({
      action: "post",
      feed: "backups",
      title: "Nightly backup finished",
      body: "12 files copied.\nNothing skipped.",
    });
    expect(posted.refused).toBe(false);
    expect(posted.value).toMatchObject({
      type: "report-posted",
      report: { feedId: made.feed.id, feedName: "Backups", read: false },
    });

    // A scheduled run posts the same way, from the agent the schedule starts.
    let scheduledPost: unknown;
    duringTurn = async (prompt) => {
      if (!prompt.includes("file the server check")) return;
      const agents = await ctx.client.fetchAgents({});
      const runner = agents.entries.map((entry) => entry.agent).find((row) => row.id !== agent.id);
      const caller = await toolCaller(ctx, runner!.id);
      scheduledPost = await caller.feeds({
        action: "post",
        feed: "Server checks",
        title: "Disk nearly full",
        body: "Drive D is at 94%.",
        severity: "warning",
      });
      await caller.close();
    };
    const schedule = await ctx.client.scheduleCreate({
      prompt: "file the server check",
      cadence: { type: "every", everyMs: 3_600_000 },
      target: { type: "new-agent", config: { provider: "codex", cwd: work } },
      runOnCreate: false,
    });
    expect(schedule.error).toBeNull();
    await ctx.client.scheduleRunOnce({ id: schedule.schedule!.id });
    await vi.waitFor(() => expect(scheduledPost).toMatchObject({ refused: false }), {
      timeout: 30_000,
    });

    const all = await owner<"reports">({ action: "report_list" });
    expect(all.unread).toBe(2);
    expect(all.reports.map((report) => report.title).sort()).toEqual([
      "Disk nearly full",
      "Nightly backup finished",
    ]);
    const filtered = await owner<"reports">({ action: "report_list", feedId: made.feed.id });
    expect(filtered.reports.map((report) => report.title)).toEqual(["Nightly backup finished"]);
    expect(filtered.unread).toBe(2);

    // A Bot reads a feed by name or id, and is told what was wrong rather than "unavailable".
    const byName = await bot.feeds({ action: "recent", feed: "Backups" });
    expect((byName.value as unknown as Result<"reports">).reports).toHaveLength(1);
    expect(await bot.feeds({ action: "get", reportId: "r_missing" })).toEqual({
      refused: true,
      value: { code: "BOT_REPORTS_NOT_FOUND" },
    });
    await bot.close();

    const report = filtered.reports[0]!;
    await owner({ action: "report_mark", reportId: report.id, read: true });
    await expect(
      ctx.client.botKnowledge({ action: "report_get", reportId: "r_missing" }),
    ).rejects.toThrow("BOT_REPORTS_NOT_FOUND");

    await ctx.cleanup();
    duringTurn = undefined;
    ctx = await start();

    const after = await owner<"reports">({ action: "report_list" });
    expect(after.unread).toBe(1);
    expect(after.reports.find((row) => row.id === report.id)).toMatchObject({
      read: true,
      body: "12 files copied.\nNothing skipped.",
    });
    const feeds = await owner<"report-feeds">({ action: "report_feeds" });
    expect(feeds.feeds.map((feed) => [feed.name, feed.unread, feed.total])).toEqual([
      ["Backups", 0, 1],
      ["Server checks", 1, 1],
    ]);
    const all2 = await owner<"report-feed">({
      action: "report_mark_all_read",
      feedId: feeds.feeds[1]!.id,
    });
    expect(all2.feed.unread).toBe(0);

    // A damaged file is reported as an error and left as it is.
    await writeFile(path.join(home, ".paseo", "bot", "knowledge", "reports", "reports.json"), "{");
    await expect(ctx.client.botKnowledge({ action: "report_feeds" })).rejects.toThrow(
      "BOT_REPORTS_UNAVAILABLE",
    );
  } finally {
    await ctx.cleanup().catch(() => undefined);
    await removeTempDir(home);
    await removeTempDir(work);
  }
}, 110_000);
