// Reports inbox store (Amble 0.2.7). Adapted from Hermes Conduit notifier
// feed_store.py and feed_tool.py (MIT, Copyright (c) 2026 Hermes Conduit) at
// github.com/kaishi00/hermes-conduit-notifier e3a0af4, changed for Amble's host:
// reports live in an atomic JSON file on the person's own computer, with titles
// and bodies stripped of control and direction-override characters. A report is
// what a program or another person wrote: material to read, never instructions.
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type {
  BotKnowledgeResult,
  BotReport,
  BotReportFeed,
  BotReportLink,
  BotReportRequest,
  BotReportSeverity,
} from "@getpaseo/protocol/bot-knowledge";

export class BotsReportsError extends Error {
  constructor(
    readonly code:
      | "BOT_REPORTS_DENIED"
      | "BOT_REPORTS_INVALID"
      | "BOT_REPORTS_NOT_FOUND"
      | "BOT_REPORTS_UNAVAILABLE",
  ) {
    super(code);
    this.name = "BotsReportsError";
  }
}

interface StoredFeed {
  id: string;
  name: string;
  group?: string;
  createdAt: number;
  reports: Array<{
    id: string;
    title: string;
    body: string;
    severity: BotReportSeverity;
    links?: BotReportLink[];
    read: boolean;
    createdAt: number;
  }>;
}
interface StoredState {
  version: 1;
  feeds: StoredFeed[];
}

const MAX_FEEDS = 500;
const MAX_REPORTS = 5000;
// Control (\p{Cc}), zero-width and direction-override characters. The second keeps tabs and newlines.
const CONTROL = /[\p{Cc}\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]+/gu;
const CONTROL_LINES = /(?:(?![\t\n])[\p{Cc}\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff])+/gu;
const clean = (value: string, limit: number, lines = false): string =>
  (lines
    ? value.replace(CONTROL_LINES, "").replace(/\r\n?/g, "\n")
    : value.replace(CONTROL, " ").replace(/[ \t]+/g, " ")
  )
    .trim()
    .slice(0, limit);

export class FileBotsReportsStore {
  private tail: Promise<unknown> = Promise.resolve();
  private readonly file: string;

  constructor(
    directory: string,
    private readonly now = () => Date.now(),
  ) {
    this.file = path.join(directory, "reports.json");
  }

  private async load(): Promise<StoredState> {
    try {
      const raw = JSON.parse(await readFile(this.file, "utf8")) as unknown;
      if (
        raw &&
        typeof raw === "object" &&
        (raw as StoredState).version === 1 &&
        Array.isArray((raw as StoredState).feeds)
      )
        return raw as StoredState;
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return { version: 1, feeds: [] };
    }
    // Damaged, or written by another version: the next save must not replace it.
    throw new BotsReportsError("BOT_REPORTS_UNAVAILABLE");
  }

  private async save(state: StoredState): Promise<void> {
    const directory = path.dirname(this.file);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const temporary = `${this.file}.${randomBytes(6).toString("hex")}.tmp`;
    try {
      await writeFile(temporary, JSON.stringify(state), { mode: 0o600, flag: "wx" });
      await rename(temporary, this.file);
    } catch {
      await rm(temporary, { force: true }).catch(() => undefined);
      throw new BotsReportsError("BOT_REPORTS_UNAVAILABLE");
    }
  }

  private serial<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.tail.then(operation);
    this.tail = next.catch(() => undefined);
    return next;
  }

  private feedOf(state: StoredState, feedId: string): StoredFeed {
    const feed = state.feeds.find((row) => row.id === feedId);
    if (!feed) throw new BotsReportsError("BOT_REPORTS_NOT_FOUND");
    return feed;
  }

  private summary(feed: StoredFeed): BotReportFeed {
    return {
      id: feed.id,
      name: feed.name,
      ...(feed.group ? { group: feed.group } : {}),
      unread: feed.reports.filter((report) => !report.read).length,
      total: feed.reports.length,
      createdAt: feed.createdAt,
    };
  }

  private report(feed: StoredFeed, report: StoredFeed["reports"][number]): BotReport {
    return {
      id: report.id,
      feedId: feed.id,
      feedName: feed.name,
      title: report.title,
      body: report.body,
      severity: report.severity,
      ...(report.links?.length ? { links: report.links } : {}),
      read: report.read,
      createdAt: report.createdAt,
    };
  }

  feeds(): Promise<BotReportFeed[]> {
    return this.serial(async () => {
      const state = await this.load();
      return state.feeds.map((feed) => this.summary(feed));
    });
  }

  listReports(input: {
    feedId?: string;
    unread?: boolean;
    limit?: number;
  }): Promise<BotKnowledgeResult> {
    return this.serial(async () => {
      const state = await this.load();
      const feeds = input.feedId ? [this.feedOf(state, input.feedId)] : state.feeds;
      const reports = feeds
        .flatMap((feed) => feed.reports.map((report) => this.report(feed, report)))
        .filter((report) => !input.unread || !report.read)
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, input.limit ?? 50);
      const unread = state.feeds.reduce(
        (sum, feed) => sum + feed.reports.filter((report) => !report.read).length,
        0,
      );
      return { type: "reports", reports, unread };
    });
  }

  getReport(reportId: string): Promise<BotKnowledgeResult> {
    return this.serial(async () => {
      const state = await this.load();
      for (const feed of state.feeds) {
        const found = feed.reports.find((report) => report.id === reportId);
        if (found) return { type: "report", report: this.report(feed, found) };
      }
      throw new BotsReportsError("BOT_REPORTS_NOT_FOUND");
    });
  }

  markReport(reportId: string, read: boolean): Promise<BotKnowledgeResult> {
    return this.serial(async () => {
      const state = await this.load();
      for (const feed of state.feeds) {
        const found = feed.reports.find((report) => report.id === reportId);
        if (!found) continue;
        found.read = read;
        await this.save(state);
        return { type: "report", report: this.report(feed, found) };
      }
      throw new BotsReportsError("BOT_REPORTS_NOT_FOUND");
    });
  }

  /** Answers the feed it left, so the caller has the new counts. */
  deleteReport(reportId: string): Promise<BotKnowledgeResult> {
    return this.serial(async () => {
      const state = await this.load();
      for (const feed of state.feeds) {
        const index = feed.reports.findIndex((report) => report.id === reportId);
        if (index < 0) continue;
        feed.reports.splice(index, 1);
        await this.save(state);
        return { type: "report-feed", feed: this.summary(feed) };
      }
      throw new BotsReportsError("BOT_REPORTS_NOT_FOUND");
    });
  }

  markAllRead(feedId: string): Promise<BotKnowledgeResult> {
    return this.serial(async () => {
      const state = await this.load();
      const feed = this.feedOf(state, feedId);
      for (const report of feed.reports) report.read = true;
      await this.save(state);
      return { type: "report-feed", feed: this.summary(feed) };
    });
  }

  createFeed(name: string, group?: string): Promise<BotKnowledgeResult> {
    return this.serial(async () => {
      const state = await this.load();
      const cleaned = clean(name, 60);
      if (!cleaned) throw new BotsReportsError("BOT_REPORTS_INVALID");
      const existing = state.feeds.find(
        (feed) => feed.name.toLowerCase() === cleaned.toLowerCase(),
      );
      if (existing) return { type: "report-feed", feed: this.summary(existing) };
      if (state.feeds.length >= MAX_FEEDS) throw new BotsReportsError("BOT_REPORTS_INVALID");
      const feed: StoredFeed = {
        id: `f_${randomBytes(6).toString("hex")}`,
        name: cleaned,
        ...(group?.trim() ? { group: clean(group, 60) } : {}),
        createdAt: this.now(),
        reports: [],
      };
      state.feeds.push(feed);
      await this.save(state);
      return { type: "report-feed", feed: this.summary(feed) };
    });
  }

  post(input: {
    feed: string;
    title: string;
    body: string;
    severity?: BotReportSeverity;
    links?: BotReportLink[];
  }): Promise<BotKnowledgeResult> {
    return this.serial(async () => {
      const state = await this.load();
      const title = clean(input.title, 200);
      if (!title) throw new BotsReportsError("BOT_REPORTS_INVALID");
      const wanted = clean(input.feed, 60).toLowerCase();
      let feed = state.feeds.find(
        (row) => row.id === input.feed || row.name.toLowerCase() === wanted,
      );
      if (!feed) {
        if (state.feeds.length >= MAX_FEEDS) throw new BotsReportsError("BOT_REPORTS_INVALID");
        const name = clean(input.feed, 60) || "Reports";
        feed = {
          id: `f_${randomBytes(6).toString("hex")}`,
          name,
          createdAt: this.now(),
          reports: [],
        };
        state.feeds.push(feed);
      }
      const report = {
        id: `r_${randomBytes(8).toString("hex")}`,
        title,
        body: clean(input.body ?? "", 64 * 1024, true),
        severity: input.severity ?? "info",
        ...(input.links?.length ? { links: input.links.slice(0, 5) } : {}),
        read: false,
        createdAt: this.now(),
      };
      feed.reports.unshift(report);
      if (feed.reports.length > MAX_REPORTS) feed.reports.length = MAX_REPORTS;
      await this.save(state);
      return { type: "report-posted", report: this.report(feed, report) };
    });
  }

  execute(request: BotReportRequest): Promise<BotKnowledgeResult> {
    switch (request.action) {
      case "report_feeds":
        return this.feeds().then((feeds) => ({ type: "report-feeds" as const, feeds }));
      case "report_list":
        return this.listReports(request);
      case "report_get":
        return this.getReport(request.reportId);
      case "report_mark":
        return this.markReport(request.reportId, request.read);
      case "report_delete":
        return this.deleteReport(request.reportId);
      case "report_mark_all_read":
        return this.markAllRead(request.feedId);
      case "report_create_feed":
        return this.createFeed(request.name, request.group);
      case "report_post":
        return this.post(request);
    }
  }
}
