// Cases adapted from Hermes Conduit notifier tests/test_feeds.py (MIT),
// github.com/kaishi00/hermes-conduit-notifier at e3a0af4, Copyright (c) 2026 Hermes Conduit.
// Rewritten against Amble's own host reports store.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { FileBotsReportsStore } from "./service.js";
import { createTempDirSync, removeTempDirSync } from "../../../../test-utils/temp-dir.js";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) removeTempDirSync(dir);
});
const make = () => {
  const dir = createTempDirSync("amble-reports-", { cleanup: "manual" });
  dirs.push(dir);
  return new FileBotsReportsStore(dir, () => 1_700_000_000_000);
};

describe("Reports inbox store", () => {
  test("a posted report creates its feed when needed and counts as unread", async () => {
    const store = make();
    const posted = await store.post({
      feed: "Server health",
      title: "Nightly backup",
      body: "All good",
      severity: "info",
    });
    expect(posted).toMatchObject({
      type: "report-posted",
      report: { feedName: "Server health", title: "Nightly backup", severity: "info", read: false },
    });
    const feeds = await store.feeds();
    expect(feeds).toHaveLength(1);
    expect(feeds[0]).toMatchObject({ name: "Server health", unread: 1, total: 1 });
    const list = await store.listReports({ unread: true });
    expect(list.type === "reports" && list.reports.length).toBe(1);
  });

  test("reading marks nothing; opening or marking a report does, and mark all read clears the feed", async () => {
    const store = make();
    const first = (await store.post({ feed: "News", title: "First", body: "a" })) as {
      report: { id: string };
    };
    await store.post({ feed: "News", title: "Second", body: "b" });
    const read = await store.getReport(first.report.id);
    expect(read.type === "report" && read.report.read).toBe(false);
    const feedId = (await store.feeds())[0]!.id;
    const marked = await store.markReport(first.report.id, true);
    expect(marked.type === "report" && marked.report.read).toBe(true);
    const after = await store.listReports({ feedId });
    expect(after.type === "reports" && after.unread).toBe(1);
    const all = await store.markAllRead(feedId);
    expect(all.type === "report-feed" && all.feed.unread).toBe(0);
    const list = await store.listReports({});
    expect(list.type === "reports" && list.reports.every((row) => row.read)).toBe(true);
  });

  test("control and direction-override characters are stripped from titles and bodies", async () => {
    const store = make();
    const posted = await store.post({
      feed: "News",
      title: "Hello\u202e world\u0000!",
      body: "line one\u202e\nline two",
    });
    expect(posted).toMatchObject({
      type: "report-posted",
      report: { title: "Hello world !", body: "line one\nline two" },
    });
  });

  test("a missing report or feed is a typed not-found error", async () => {
    const store = make();
    await expect(store.getReport("r_missing")).rejects.toMatchObject({
      code: "BOT_REPORTS_NOT_FOUND",
    });
    await expect(store.markAllRead("f_missing")).rejects.toMatchObject({
      code: "BOT_REPORTS_NOT_FOUND",
    });
  });

  test("reports are still there for a new store over the same folder", async () => {
    const store = make();
    await store.post({ feed: "News", title: "First", body: "a" });
    const reopened = new FileBotsReportsStore(dirs.at(-1)!);
    expect(await reopened.feeds()).toMatchObject([{ name: "News", unread: 1, total: 1 }]);
  });

  test("a feed name that only differs by control characters is the same feed", async () => {
    const store = make();
    await store.post({ feed: "Backups", title: "First", body: "" });
    await store.post({ feed: "Backups\u200b", title: "Second", body: "" });
    expect(await store.feeds()).toMatchObject([{ name: "Backups", total: 2 }]);
  });

  test.each(["{", JSON.stringify({ version: 2, feeds: [] })])(
    "a file that cannot be read (%s) is an error and is not replaced",
    async (content) => {
      const store = make();
      const file = path.join(dirs.at(-1)!, "reports.json");
      await writeFile(file, content);
      await expect(store.post({ feed: "News", title: "First", body: "" })).rejects.toMatchObject({
        code: "BOT_REPORTS_UNAVAILABLE",
      });
      expect(await readFile(file, "utf8")).toBe(content);
    },
  );

  test("deleting one report keeps the others and answers the feed's new counts", async () => {
    const store = make();
    const first = (await store.post({ feed: "News", title: "First", body: "a" })) as {
      report: { id: string };
    };
    await store.post({ feed: "News", title: "Second", body: "b" });

    const deleted = await store.deleteReport(first.report.id);

    expect(deleted).toMatchObject({ type: "report-feed", feed: { total: 1, unread: 1 } });
    await expect(store.getReport(first.report.id)).rejects.toMatchObject({
      code: "BOT_REPORTS_NOT_FOUND",
    });
    await expect(store.deleteReport(first.report.id)).rejects.toMatchObject({
      code: "BOT_REPORTS_NOT_FOUND",
    });
  });
});
