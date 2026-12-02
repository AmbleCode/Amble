import { describe, expect, it, vi } from "vitest";
import { createArtifactCatalog, createArtifactCatalogCache, type CatalogSnapshot } from "./catalog";
import { historyPage, timelinePage } from "./fixtures";

describe("artifact discovery batches", () => {
  const references = (start: number, count: number, hasOlder: boolean) =>
    timelinePage(
      start,
      {
        type: "assistant_message",
        text: Array.from(
          { length: count },
          (_, index) => `[Report](report-${start - index}.pdf)`,
        ).join("\n"),
      },
      { hasOlder },
    );

  it("pauses at 25 references and finds all remaining timeline pages on one Find more", async () => {
    const client = {
      fetchAgentHistory: vi.fn().mockResolvedValue(historyPage()),
      fetchAgentTimeline: vi
        .fn()
        .mockResolvedValueOnce(references(75, 25, true))
        .mockResolvedValueOnce(references(50, 25, true))
        .mockResolvedValueOnce(references(25, 5, false)),
    };
    const catalog = createArtifactCatalog([{ serverId: "pc", serverName: "PC", client }]);
    await catalog.load();
    expect(client.fetchAgentTimeline).toHaveBeenCalledOnce();
    expect(catalog.getSnapshot()).toMatchObject({ limit: 25, hasMore: true });
    expect(catalog.getSnapshot().entries).toHaveLength(25);
    await catalog.load();
    expect(client.fetchAgentTimeline).toHaveBeenCalledOnce();
    await catalog.findMore();
    expect(client.fetchAgentTimeline.mock.calls[1][1]).toMatchObject({
      direction: "before",
      cursor: { epoch: "epoch", seq: 75 },
    });
    expect(client.fetchAgentTimeline.mock.calls[2][1]).toMatchObject({
      direction: "before",
      cursor: { epoch: "epoch", seq: 50 },
    });
    expect(catalog.getSnapshot()).toMatchObject({ limit: Infinity, hasMore: false });
    expect(catalog.getSnapshot().entries).toHaveLength(55);
    expect(catalog.getSnapshot().hosts[0].status).toBe("ready");
    expect(client.fetchAgentHistory).toHaveBeenCalledOnce();
    expect(client.fetchAgentTimeline).toHaveBeenCalledTimes(3);
  });

  it("pauses before older directory pages, resumes conversations and resets the budget on Refresh", async () => {
    const directory = (start: number, next: string | null) => ({
      ...historyPage("unused", next),
      entries: Array.from(
        { length: 25 },
        (_, index) => historyPage(`agent-${start - index}`).entries[0],
      ),
    });
    const client = {
      fetchAgentHistory: vi
        .fn()
        .mockImplementation(async ({ page }: { page: { cursor?: string } }) => {
          if (page.cursor === "older") return directory(25, null);
          if (page.cursor === "middle") return directory(50, "older");
          return directory(75, "middle");
        }),
      fetchAgentTimeline: vi
        .fn()
        .mockImplementation(async (id: string) => references(Number(id.slice(6)), 1, false)),
    };
    const catalog = createArtifactCatalog([{ serverId: "pc", serverName: "PC", client }]);
    await catalog.load();
    expect(client.fetchAgentHistory).toHaveBeenCalledOnce();
    expect(client.fetchAgentTimeline).toHaveBeenCalledTimes(25);
    await catalog.findMore();
    expect(client.fetchAgentHistory.mock.calls[1][0].page.cursor).toBe("middle");
    expect(client.fetchAgentHistory.mock.calls[2][0].page.cursor).toBe("older");
    expect(client.fetchAgentTimeline).toHaveBeenCalledTimes(75);
    expect(catalog.getSnapshot()).toMatchObject({ hasMore: false, limit: Infinity });
    await catalog.refresh();
    expect(catalog.getSnapshot()).toMatchObject({ hasMore: true, limit: 25 });
    expect(client.fetchAgentHistory).toHaveBeenCalledTimes(4);
    expect(client.fetchAgentTimeline).toHaveBeenCalledTimes(100);
    expect(catalog.getSnapshot().entries).toHaveLength(75);
  });

  it("bounds initial sparse discovery, then finds all remaining sparse pages without another click", async () => {
    const client = {
      fetchAgentHistory: vi.fn().mockResolvedValue(historyPage()),
      fetchAgentTimeline: vi.fn().mockImplementation(async () =>
        timelinePage(
          100 - client.fetchAgentTimeline.mock.calls.length,
          {
            type: "assistant_message",
            text: "No deliverables in this page.",
          },
          { hasOlder: client.fetchAgentTimeline.mock.calls.length < 80 },
        ),
      ),
    };
    const catalog = createArtifactCatalog([{ serverId: "pc", serverName: "PC", client }]);
    await catalog.load();
    expect(client.fetchAgentTimeline).toHaveBeenCalledTimes(25);
    expect(catalog.getSnapshot()).toMatchObject({ entries: [], hasMore: true });
    await catalog.load();
    expect(client.fetchAgentTimeline).toHaveBeenCalledTimes(25);
    await catalog.findMore();
    expect(client.fetchAgentTimeline).toHaveBeenCalledTimes(80);
    expect(client.fetchAgentHistory).toHaveBeenCalledOnce();
    expect(catalog.getSnapshot().hasMore).toBe(false);
  });

  it("shares the initial budget across computers and finds the remainder on both with one click", async () => {
    const clientFor = () => ({
      fetchAgentHistory: vi.fn().mockResolvedValue(historyPage()),
      fetchAgentTimeline: vi
        .fn()
        .mockResolvedValueOnce(references(75, 15, true))
        .mockResolvedValueOnce(references(55, 15, false)),
    });
    const first = clientFor();
    const second = clientFor();
    const catalog = createArtifactCatalog([
      { serverId: "mac", serverName: "Mac", client: first },
      { serverId: "pc", serverName: "PC", client: second },
    ]);
    await catalog.load();
    expect(catalog.getSnapshot()).toMatchObject({ limit: 25, hasMore: true });
    expect(catalog.getSnapshot().entries).toHaveLength(30);
    expect(first.fetchAgentTimeline).toHaveBeenCalledOnce();
    expect(second.fetchAgentTimeline).toHaveBeenCalledOnce();
    await catalog.findMore();
    expect(catalog.getSnapshot().entries).toHaveLength(60);
    expect(catalog.getSnapshot()).toMatchObject({ limit: Infinity, hasMore: false });
    expect(first.fetchAgentTimeline).toHaveBeenCalledTimes(2);
    expect(second.fetchAgentTimeline).toHaveBeenCalledTimes(2);
  });

  it("retains a paused batch on navigation but withdraws it when access is revoked", async () => {
    const client = {
      fetchAgentHistory: vi.fn().mockResolvedValue(historyPage()),
      fetchAgentTimeline: vi.fn().mockResolvedValue(references(75, 25, true)),
    };
    const host = { serverId: "pc", serverName: "PC", client };
    const cache = createArtifactCatalogCache();
    const catalog = createArtifactCatalog([host], cache);
    await catalog.load();
    catalog.dispose();
    const reopened = createArtifactCatalog([host], cache);
    expect(reopened.getSnapshot().entries).toHaveLength(25);
    await reopened.load();
    expect(client.fetchAgentTimeline).toHaveBeenCalledTimes(2);
    reopened.updateHosts([{ ...host, denied: true }]);
    await reopened.findMore();
    expect(reopened.getSnapshot()).toMatchObject({ entries: [], hasMore: false });
    expect(client.fetchAgentTimeline).toHaveBeenCalledTimes(2);
  });

  it("withdraws paused discoveries when the remainder search is denied", async () => {
    const client = {
      fetchAgentHistory: vi.fn().mockResolvedValue(historyPage()),
      fetchAgentTimeline: vi
        .fn()
        .mockResolvedValueOnce(references(75, 25, true))
        .mockRejectedValueOnce(new Error("Permission denied")),
    };
    const catalog = createArtifactCatalog([{ serverId: "pc", serverName: "PC", client }]);
    await catalog.load();
    expect(catalog.getSnapshot().entries).toHaveLength(25);
    await catalog.findMore();
    expect(catalog.getSnapshot()).toMatchObject({ entries: [], hasMore: false, limit: Infinity });
    expect(catalog.getSnapshot().hosts[0].status).toBe("error");
    await catalog.load();
    expect(client.fetchAgentTimeline).toHaveBeenCalledTimes(2);
  });

  it("does not resume a sparse paused computer when a new computer connects", async () => {
    const first = {
      fetchAgentHistory: vi.fn().mockResolvedValue(historyPage()),
      fetchAgentTimeline: vi
        .fn()
        .mockImplementation(async () =>
          timelinePage(
            100 - first.fetchAgentTimeline.mock.calls.length,
            { type: "assistant_message", text: "No references" },
            { hasOlder: true },
          ),
        ),
    };
    const second = {
      fetchAgentHistory: vi.fn().mockResolvedValue(historyPage()),
      fetchAgentTimeline: vi.fn().mockResolvedValue(references(75, 25, false)),
    };
    const host = { serverId: "mac", serverName: "Mac", client: first };
    const catalog = createArtifactCatalog([host]);
    await catalog.load();
    expect(first.fetchAgentTimeline).toHaveBeenCalledTimes(25);
    catalog.updateHosts([host, { serverId: "pc", serverName: "PC", client: second }]);
    await catalog.load();
    expect(second.fetchAgentTimeline).toHaveBeenCalledOnce();
    expect(first.fetchAgentTimeline).toHaveBeenCalledTimes(25);
    expect(catalog.getSnapshot()).toMatchObject({ limit: 25, hasMore: true });
    catalog.dispose();
  });

  it("coalesces repeated Find more clicks and fences a late continuation after leaving", async () => {
    let finish: (page: ReturnType<typeof timelinePage>) => void = () => {};
    const client = {
      fetchAgentHistory: vi.fn().mockResolvedValue(historyPage()),
      fetchAgentTimeline: vi
        .fn()
        .mockResolvedValueOnce(references(75, 25, true))
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              finish = resolve;
            }),
        ),
    };
    const catalog = createArtifactCatalog([{ serverId: "pc", serverName: "PC", client }]);
    await catalog.load();
    const more = catalog.findMore();
    const duplicate = catalog.findMore();
    expect(duplicate).toBe(more);
    expect(catalog.getSnapshot().limit).toBe(Infinity);
    await vi.waitFor(() => expect(client.fetchAgentTimeline).toHaveBeenCalledTimes(2));
    catalog.dispose();
    finish(references(50, 25, true));
    await more;
    expect(catalog.getSnapshot().entries).toEqual([]);
    expect(client.fetchAgentTimeline).toHaveBeenCalledTimes(2);
  });
});

describe("artifact time-frame searches", () => {
  const now = Date.parse("2026-10-08T12:00:00Z");
  const date = (days: number) => new Date(now - days * 86_400_000).toISOString();
  const conversation = (days: number) => {
    const entry = historyPage(`day-${days}`).entries[0];
    return { ...entry, agent: { ...entry.agent, updatedAt: date(days) } };
  };
  const reference = (days: number) => {
    const page = timelinePage(days + 1, {
      type: "assistant_message",
      text: `[Report](report-${days}.pdf)`,
    });
    page.entries.forEach((entry) => {
      entry.timestamp = date(days);
    });
    return page;
  };
  const clientFor = () => ({
    fetchAgentHistory: vi.fn().mockResolvedValue({
      ...historyPage(),
      entries: [0, 30, 31, 60, 61, 90, 91].map(conversation),
    }),
    fetchAgentTimeline: vi
      .fn()
      .mockImplementation(async (id: string) => reference(Number(id.slice(4)))),
  });

  it.each([
    ["last30", [0, 30]],
    ["last60", [0, 30, 31, 60]],
    ["last90", [0, 30, 31, 60, 61, 90]],
    ["all", [0, 30, 31, 60, 61, 90, 91]],
  ] as const)(
    "%s skips older conversation timelines while retaining the inclusive boundary",
    async (timeFrame, days) => {
      const client = clientFor();
      const catalog = createArtifactCatalog(
        [{ serverId: "pc", serverName: "PC", client }],
        undefined,
        { timeFrame, now: () => now },
      );
      await catalog.load();
      expect(client.fetchAgentTimeline.mock.calls.map(([id]) => id)).toEqual(
        days.map((day) => `day-${day}`),
      );
      expect(catalog.getSnapshot().entries.map((entry) => entry.artifact.label)).toEqual(
        days.map((day) => `report-${day}.pdf`),
      );
      expect(catalog.getSnapshot().hosts[0].status).toBe("ready");
    },
  );

  it("filters actual reference dates, searches unknown conversation dates and continues nonchronological pages", async () => {
    const client = clientFor();
    const unknown = conversation(0);
    unknown.agent.updatedAt = "unknown";
    client.fetchAgentHistory.mockResolvedValue({ ...historyPage(), entries: [unknown] });
    const old = reference(91);
    client.fetchAgentTimeline
      .mockResolvedValueOnce({ ...old, hasOlder: true })
      .mockResolvedValueOnce(reference(1));
    const catalog = createArtifactCatalog(
      [{ serverId: "pc", serverName: "PC", client }],
      undefined,
      { timeFrame: "last30", now: () => now },
    );
    await catalog.load();
    expect(client.fetchAgentTimeline).toHaveBeenCalledTimes(2);
    expect(catalog.getSnapshot().entries.map((entry) => entry.artifact.label)).toEqual([
      "report-1.pdf",
    ]);
    expect(catalog.getSnapshot().hosts[0].status).toBe("ready");
  });

  it("keeps wider cached metadata, reconciles recent references and rechecks each selected range once", async () => {
    const client = clientFor();
    const cache = createArtifactCatalogCache();
    const host = { serverId: "pc", serverName: "PC", client };
    const catalog = createArtifactCatalog([host], cache, { now: () => now });
    await catalog.load();
    catalog.setTimeFrame("last30");
    expect(catalog.getSnapshot().entries).toHaveLength(2);
    client.fetchAgentTimeline.mockClear();
    await catalog.load();
    expect(client.fetchAgentTimeline).toHaveBeenCalledTimes(2);
    catalog.setTimeFrame("last30");
    await catalog.load();
    expect(client.fetchAgentTimeline).toHaveBeenCalledTimes(2);
    client.fetchAgentHistory.mockResolvedValueOnce({ ...historyPage(), entries: [] });
    await catalog.refresh();
    expect(catalog.getSnapshot().entries).toEqual([]);
    catalog.dispose();
    const reopened = createArtifactCatalog([host], cache, { timeFrame: "all", now: () => now });
    expect(reopened.getSnapshot().entries.map((entry) => entry.artifact.label)).toEqual(
      [31, 60, 61, 90, 91].map((day) => `report-${day}.pdf`),
    );
    await reopened.load();
    expect(reopened.getSnapshot().entries).toHaveLength(7);
  });

  it.each(["last30", "all"] as const)(
    "retires a late %s reply when the selected time frame changes",
    async (timeFrame) => {
      const client = clientFor();
      let finish: (page: ReturnType<typeof reference>) => void = () => {};
      client.fetchAgentHistory.mockResolvedValue({ ...historyPage(), entries: [conversation(0)] });
      client.fetchAgentTimeline.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
      const catalog = createArtifactCatalog(
        [{ serverId: "pc", serverName: "PC", client }],
        undefined,
        { timeFrame, now: () => now },
      );
      const previous = catalog.load();
      await vi.waitFor(() => expect(client.fetchAgentTimeline).toHaveBeenCalledTimes(1));
      catalog.setTimeFrame(timeFrame === "all" ? "last30" : "all");
      await catalog.load();
      finish(reference(15));
      await previous;
      expect(catalog.getSnapshot().entries.map((entry) => entry.artifact.label)).toEqual([
        "report-0.pdf",
      ]);
      expect(catalog.getSnapshot().hosts[0].status).toBe("ready");
    },
  );

  it("cannot revive wider cached references after authority is denied during a bounded search", async () => {
    const client = clientFor();
    const host = { serverId: "pc", serverName: "PC", client };
    const catalog = createArtifactCatalog([host], undefined, { now: () => now });
    await catalog.load();
    catalog.setTimeFrame("last30");
    client.fetchAgentTimeline.mockRejectedValueOnce(new Error("Permission denied"));
    await catalog.load();
    expect(catalog.getSnapshot().hosts[0].status).toBe("error");
    catalog.setTimeFrame("all");
    expect(catalog.getSnapshot().entries).toEqual([]);
  });
});

describe("artifact catalog history loading", () => {
  const clientFor = () => ({
    fetchAgentHistory: vi.fn().mockResolvedValue(historyPage()),
    fetchAgentTimeline: vi.fn().mockResolvedValue(timelinePage()),
  });

  it.each(["DAEMON_REQUEST_TIMEOUT", "invalid_response"])(
    "continues after a %s history read without discarding prior discoveries",
    async (code) => {
      const client = clientFor();
      client.fetchAgentHistory.mockResolvedValue({
        ...historyPage(),
        entries: [
          historyPage("first").entries[0],
          historyPage("broken").entries[0],
          historyPage("last").entries[0],
        ],
      });
      client.fetchAgentTimeline
        .mockResolvedValueOnce(timelinePage(3))
        .mockRejectedValueOnce(Object.assign(new Error("Unreadable response"), { code }))
        .mockResolvedValueOnce(
          timelinePage(1, { type: "assistant_message", text: "[Last](last.pdf)" }),
        );
      const catalog = createArtifactCatalog([{ serverId: "pc", serverName: "PC", client }]);
      await catalog.load();
      expect(catalog.getSnapshot().entries).toHaveLength(2);
      expect(catalog.getSnapshot().hosts[0].status).toBe("partial");
    },
  );

  it("retains discoveries on a directory timeout but withdraws them on an error response denying reads", async () => {
    const client = clientFor();
    client.fetchAgentHistory
      .mockResolvedValueOnce(historyPage("first", "older"))
      .mockRejectedValueOnce(
        Object.assign(new Error("Timeout"), { code: "DAEMON_REQUEST_TIMEOUT" }),
      );
    const catalog = createArtifactCatalog([{ serverId: "pc", serverName: "PC", client }]);
    await catalog.load();
    expect(catalog.getSnapshot().entries).toHaveLength(1);
    expect(catalog.getSnapshot().hosts[0].status).toBe("partial");
    client.fetchAgentTimeline.mockResolvedValueOnce(
      timelinePage(1, undefined, { error: "Permission denied" }),
    );
    await catalog.refresh();
    expect(catalog.getSnapshot().entries).toEqual([]);
    expect(catalog.getSnapshot().hosts[0].status).toBe("error");
  });

  it("keeps discoveries and continues past a conversation whose saved provider was removed", async () => {
    const client = clientFor();
    client.fetchAgentHistory.mockResolvedValue({
      ...historyPage(),
      entries: [
        historyPage("first").entries[0],
        historyPage("removed").entries[0],
        historyPage("last").entries[0],
      ],
    });
    client.fetchAgentTimeline
      .mockResolvedValueOnce(
        timelinePage(3, { type: "assistant_message", text: "[First](first.pdf)" }),
      )
      .mockRejectedValueOnce(
        new Error("Agent removed references unavailable provider 'old-account'"),
      )
      .mockResolvedValueOnce(
        timelinePage(1, { type: "assistant_message", text: "[Last](last.pdf)" }),
      );
    const cache = createArtifactCatalogCache();
    const host = { serverId: "pc", serverName: "PC", client };
    const catalog = createArtifactCatalog([host], cache);
    await catalog.load();
    expect(catalog.getSnapshot().entries.map((entry) => entry.artifact.label)).toEqual([
      "first.pdf",
      "last.pdf",
    ]);
    expect(catalog.getSnapshot().hosts[0].status).toBe("partial");
    catalog.dispose();
    expect(createArtifactCatalog([host], cache).getSnapshot().entries).toHaveLength(2);
  });

  it("retains cached references only for unreadable conversations while reconciling successful ones", async () => {
    const client = clientFor();
    client.fetchAgentHistory.mockResolvedValue({
      ...historyPage(),
      entries: [historyPage("first").entries[0], historyPage("second").entries[0]],
    });
    client.fetchAgentTimeline
      .mockResolvedValueOnce(
        timelinePage(3, { type: "assistant_message", text: "[First](first.pdf)" }),
      )
      .mockResolvedValueOnce(
        timelinePage(1, { type: "assistant_message", text: "[Old](old.pdf)" }),
      );
    const catalog = createArtifactCatalog([{ serverId: "pc", serverName: "PC", client }]);
    await catalog.load();
    client.fetchAgentTimeline
      .mockRejectedValueOnce(new Error("Agent first has no persisted history"))
      .mockResolvedValueOnce(
        timelinePage(2, { type: "assistant_message", text: "[New](new.pdf)" }),
      );
    await catalog.refresh();
    expect(catalog.getSnapshot().entries.map((entry) => entry.artifact.label)).toEqual([
      "first.pdf",
      "new.pdf",
    ]);
    expect(catalog.getSnapshot().hosts[0].status).toBe("partial");
    client.fetchAgentHistory.mockRejectedValueOnce(new Error("Permission denied"));
    await catalog.refresh();
    expect(catalog.getSnapshot().entries).toEqual([]);
  });

  it("keeps authorized cold discoveries when leaving, but cannot revive them after revocation", async () => {
    const client = clientFor();
    client.fetchAgentTimeline
      .mockResolvedValueOnce(timelinePage(10, undefined, { hasOlder: true }))
      .mockImplementationOnce(() => new Promise(() => {}));
    const cache = createArtifactCatalogCache();
    const host = { serverId: "pc", serverName: "PC", client };
    const catalog = createArtifactCatalog([host], cache);
    void catalog.load();
    await vi.waitFor(() => expect(catalog.getSnapshot().entries).toHaveLength(1));
    catalog.dispose();
    const returned = createArtifactCatalog([host], cache);
    expect(returned.getSnapshot().entries).toHaveLength(1);
    expect(returned.getSnapshot().hosts[0].status).toBe("partial");
    returned.updateHosts([{ ...host, denied: true }]);
    returned.dispose();
    expect(createArtifactCatalog([host], cache).getSnapshot().entries).toEqual([]);
  });

  it("publishes a cold timeline page before older history completes and withdraws it on denial", async () => {
    let reject: (error: Error) => void = () => {};
    const client = clientFor();
    client.fetchAgentTimeline
      .mockResolvedValueOnce(timelinePage(10, undefined, { hasOlder: true }))
      .mockImplementationOnce(
        () =>
          new Promise((_resolve, fail) => {
            reject = fail;
          }),
      );
    const cache = createArtifactCatalogCache();
    const host = { serverId: "mac", serverName: "Mac", client };
    const catalog = createArtifactCatalog([host], cache);
    const run = catalog.load();
    await vi.waitFor(() => expect(client.fetchAgentTimeline).toHaveBeenCalledTimes(2));
    expect(catalog.getSnapshot().entries[0].artifact.label).toBe("report.pdf");
    expect(catalog.getSnapshot().hosts[0]).toMatchObject({ status: "loading", conversations: 0 });
    expect(createArtifactCatalog([host], cache).getSnapshot().entries).toEqual([]);
    reject(new Error("Denied"));
    await run;
    expect(catalog.getSnapshot().entries).toEqual([]);
    expect(catalog.getSnapshot().hosts[0].status).toBe("error");
  });

  it("reconciles a completed host before another cold host finishes", async () => {
    let finish: (page: ReturnType<typeof historyPage>) => void = () => {};
    const first = clientFor();
    const second = clientFor();
    second.fetchAgentHistory.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const catalog = createArtifactCatalog([
      { serverId: "mac", serverName: "Mac", client: first },
      { serverId: "pc", serverName: "PC", client: second },
    ]);
    const run = catalog.load();
    await vi.waitFor(() => expect(catalog.getSnapshot().hosts[0].status).toBe("ready"));
    expect(catalog.getSnapshot().entries.map((entry) => entry.serverId)).toEqual(["mac"]);
    expect(catalog.getSnapshot().hosts[1].status).toBe("loading");
    finish(historyPage());
    await run;
    expect(catalog.getSnapshot().entries).toHaveLength(2);
  });

  it("restarts after effect disposal without waiting for the retired request or accepting its reply", async () => {
    let finish: (page: ReturnType<typeof historyPage>) => void = () => {};
    const client = clientFor();
    client.fetchAgentHistory.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const host = { serverId: "mac", serverName: "Mac", client };
    const catalog = createArtifactCatalog([host]);
    const retired = catalog.load();
    const queued = catalog.load();
    catalog.dispose();
    catalog.updateHosts([host]);
    await catalog.load();
    expect(catalog.getSnapshot().entries).toHaveLength(1);
    finish(historyPage("retired"));
    await Promise.all([retired, queued]);
    expect(client.fetchAgentHistory).toHaveBeenCalledTimes(2);
    expect(catalog.getSnapshot().entries[0].agentId).toBe("agent");
  });

  it("withdraws cold discoveries on revocation and rejects late replies even after reconnection", async () => {
    let finish: (page: ReturnType<typeof timelinePage>) => void = () => {};
    const client = clientFor();
    client.fetchAgentTimeline
      .mockResolvedValueOnce(timelinePage(10, undefined, { hasOlder: true }))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
    const host = { serverId: "mac", serverName: "Mac", client };
    const catalog = createArtifactCatalog([host]);
    const run = catalog.load();
    await vi.waitFor(() => expect(client.fetchAgentTimeline).toHaveBeenCalledTimes(2));
    expect(catalog.getSnapshot().entries).toHaveLength(1);
    catalog.updateHosts([{ ...host, denied: true }]);
    expect(catalog.getSnapshot().entries).toEqual([]);
    catalog.updateHosts([host]);
    finish(timelinePage(1, { type: "assistant_message", text: "[Late](late.pdf)" }));
    await run;
    expect(catalog.getSnapshot().entries).toEqual([]);
  });

  it("shows cached results on reopening and reconciles once per visit without connection retries", async () => {
    const client = clientFor();
    const host = { serverId: "mac", serverName: "Mac", client };
    const cache = createArtifactCatalogCache();
    const catalog = createArtifactCatalog([{ ...host, connected: false }], cache);
    await catalog.load();
    expect(client.fetchAgentHistory).not.toHaveBeenCalled();
    catalog.updateHosts([host]);
    await catalog.load();
    expect(catalog.getSnapshot().entries).toHaveLength(1);
    const entries = catalog.getSnapshot().entries;
    catalog.updateHosts([{ ...host, connected: false }]);
    expect(catalog.getSnapshot().entries).toBe(entries);
    catalog.updateHosts([host]);
    await catalog.load();
    catalog.dispose();
    const returned = createArtifactCatalog([host], cache);
    expect(returned.getSnapshot().entries).toEqual(entries);
    await returned.load();
    expect(client.fetchAgentHistory).toHaveBeenCalledTimes(2);
    expect(client.fetchAgentTimeline).toHaveBeenCalledTimes(2);
    returned.updateHosts([{ ...host, connected: false }]);
    returned.updateHosts([host]);
    await returned.load();
    expect(client.fetchAgentHistory).toHaveBeenCalledTimes(2);
    await returned.refresh();
    expect(client.fetchAgentHistory).toHaveBeenCalledTimes(3);
  });

  it("keeps the cache searchable while checking, then replaces removed and newly found references", async () => {
    const client = clientFor();
    const host = { serverId: "mac", serverName: "Mac", client };
    const cache = createArtifactCatalogCache();
    const first = createArtifactCatalog([host], cache);
    await first.load();
    first.dispose();
    let finish: (page: ReturnType<typeof timelinePage>) => void = () => {};
    client.fetchAgentTimeline.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const reopened = createArtifactCatalog([host], cache);
    expect(reopened.getSnapshot().entries[0].artifact.label).toBe("report.pdf");
    const entries = reopened.getSnapshot().entries;
    const run = reopened.load();
    await vi.waitFor(() => expect(client.fetchAgentTimeline).toHaveBeenCalledTimes(2));
    expect(reopened.getSnapshot().entries).toBe(entries);
    expect(reopened.getSnapshot().hosts[0].status).toBe("loading");
    finish(timelinePage(2, { type: "assistant_message", text: "[New](updated.pdf)" }));
    await run;
    expect(reopened.getSnapshot().entries.map((entry) => entry.artifact.label)).toEqual([
      "updated.pdf",
    ]);
    reopened.dispose();
    client.fetchAgentHistory.mockResolvedValueOnce({ ...historyPage(), entries: [] });
    const empty = createArtifactCatalog([host], cache);
    expect(empty.getSnapshot().entries[0].artifact.label).toBe("updated.pdf");
    await empty.load();
    expect(empty.getSnapshot().entries).toEqual([]);
  });

  it("reconciles a connected host while retaining cached artifacts from a disconnected computer", async () => {
    const mac = clientFor();
    const pc = clientFor();
    const hosts = [
      { serverId: "mac", serverName: "Mac", client: mac },
      { serverId: "pc", serverName: "PC", client: pc },
    ];
    const cache = createArtifactCatalogCache();
    const first = createArtifactCatalog(hosts, cache);
    await first.load();
    first.dispose();
    mac.fetchAgentHistory.mockResolvedValueOnce({ ...historyPage(), entries: [] });
    const reopened = createArtifactCatalog([hosts[0], { ...hosts[1], connected: false }], cache);
    expect(reopened.getSnapshot().entries).toHaveLength(2);
    await reopened.load();
    expect(reopened.getSnapshot().entries.map((entry) => entry.serverId)).toEqual(["pc"]);
    expect(pc.fetchAgentHistory).toHaveBeenCalledOnce();
  });

  it("keeps cached results visible during Refresh and withdraws them on denial", async () => {
    const client = clientFor();
    const catalog = createArtifactCatalog([{ serverId: "mac", serverName: "Mac", client }]);
    await catalog.load();
    const entries = catalog.getSnapshot().entries;
    let reject: (error: Error) => void = () => {};
    client.fetchAgentHistory.mockImplementationOnce(
      () =>
        new Promise((_resolve, fail) => {
          reject = fail;
        }),
    );
    const refresh = catalog.refresh();
    expect(catalog.getSnapshot().entries).toBe(entries);
    reject(new Error("Denied"));
    await refresh;
    expect(catalog.getSnapshot().entries).toEqual([]);
    expect(catalog.getSnapshot().hosts[0].status).toBe("error");
    await catalog.load();
    expect(client.fetchAgentHistory).toHaveBeenCalledTimes(2);
  });

  it("retires cached metadata on replacement authority, refusal and host removal without auto retries", async () => {
    const client = clientFor();
    const host = { serverId: "mac", serverName: "Mac", client };
    const cache = createArtifactCatalogCache();
    const catalog = createArtifactCatalog([host], cache);
    await catalog.load();
    const replacement = clientFor();
    catalog.updateHosts([{ ...host, client: replacement }]);
    await catalog.load();
    expect(catalog.getSnapshot().entries).toEqual([]);
    expect(replacement.fetchAgentHistory).not.toHaveBeenCalled();
    await catalog.refresh();
    expect(catalog.getSnapshot().entries).toHaveLength(1);
    catalog.updateHosts([{ ...host, client: replacement, denied: true }]);
    expect(catalog.getSnapshot().entries).toEqual([]);
    await catalog.refresh();
    expect(replacement.fetchAgentHistory).toHaveBeenCalledOnce();
    catalog.updateHosts([]);
    expect(cache.size).toBe(0);
  });

  it("searches a newly connected computer after an ongoing search without rescanning the first", async () => {
    const first = clientFor();
    const second = clientFor();
    let finish: (page: ReturnType<typeof historyPage>) => void = () => {};
    first.fetchAgentHistory.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const hosts = [
      { serverId: "mac", serverName: "Mac", client: first },
      { serverId: "pc", serverName: "PC", client: second, connected: false },
    ];
    const catalog = createArtifactCatalog(hosts);
    const initial = catalog.load();
    catalog.updateHosts(hosts.map((host) => Object.assign({}, host, { connected: true })));
    const connected = catalog.load();
    finish(historyPage());
    await Promise.all([initial, connected]);
    expect(first.fetchAgentHistory).toHaveBeenCalledOnce();
    expect(second.fetchAgentHistory).toHaveBeenCalledOnce();
    expect(catalog.getSnapshot().entries).toHaveLength(2);
  });

  it("does not resume queued automatic loading after leaving or accept a removed queued host", async () => {
    const first = clientFor();
    const second = clientFor();
    const removed = clientFor();
    let finish: (page: ReturnType<typeof historyPage>) => void = () => {};
    first.fetchAgentHistory.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const hosts = [
      { serverId: "mac", serverName: "Mac", client: first },
      { serverId: "pc", serverName: "PC", client: second },
      { serverId: "removed", serverName: "Removed", client: removed },
    ];
    const catalog = createArtifactCatalog(hosts);
    const run = catalog.load();
    const queued = catalog.load();
    catalog.updateHosts(hosts.slice(0, 2));
    catalog.dispose();
    finish(historyPage());
    await Promise.all([run, queued]);
    expect(removed.fetchAgentHistory).not.toHaveBeenCalled();
    expect(first.fetchAgentHistory).toHaveBeenCalledOnce();
    expect(catalog.getSnapshot().entries).toEqual([]);
  });

  it("paginates both archived conversations and canonical history, preserving progress and real times", async () => {
    const fetchAgentHistory = vi
      .fn()
      .mockResolvedValueOnce(historyPage("agent", "next"))
      .mockResolvedValueOnce(historyPage("other"));
    const fetchAgentTimeline = vi
      .fn()
      .mockResolvedValueOnce(timelinePage(10, undefined, { hasOlder: true }))
      .mockResolvedValueOnce(
        timelinePage(1, { type: "assistant_message", text: "[Older](older.pdf)" }),
      )
      .mockResolvedValueOnce(timelinePage(20));
    const catalog = createArtifactCatalog([
      { serverId: "mac", serverName: "Mac", client: { fetchAgentHistory, fetchAgentTimeline } },
    ]);
    const progress: CatalogSnapshot[] = [];
    catalog.subscribe(() => progress.push(catalog.getSnapshot()));
    await catalog.refresh();
    expect(fetchAgentHistory.mock.calls[0][0].filter).toEqual({ includeArchived: true });
    expect(fetchAgentHistory.mock.calls[1][0].page.cursor).toBe("next");
    expect(fetchAgentTimeline.mock.calls[1][1]).toMatchObject({
      direction: "before",
      cursor: { epoch: "epoch", seq: 10 },
      projection: "canonical",
    });
    const result = catalog.getSnapshot();
    expect(result.entries).toHaveLength(2);
    expect(result.entries.find((entry) => entry.artifact.label === "report.pdf")).toMatchObject({
      mentionedAt: 20000,
      archived: true,
      agentId: "other",
    });
    expect(result.hosts[0]).toMatchObject({ status: "ready", conversations: 2 });
    // Cold discoveries are published while saved history is still loading.
    expect(
      progress.some((entry) => entry.entries.length > 0 && entry.hosts[0].status === "loading"),
    ).toBe(true);
    expect(progress.some((entry) => entry.hosts[0].conversations === 1)).toBe(true);
  });

  it("withdraws metadata on denial, reports offline separately and continues other computers", async () => {
    const denied = {
      fetchAgentHistory: vi.fn().mockResolvedValue(historyPage()),
      fetchAgentTimeline: vi
        .fn()
        .mockResolvedValueOnce(timelinePage(10, undefined, { hasOlder: true }))
        .mockRejectedValue(new Error("Denied: private path")),
    };
    const catalog = createArtifactCatalog([
      { serverId: "denied", serverName: "Denied", client: denied },
      { serverId: "offline", serverName: "Offline", client: null },
      {
        serverId: "allowed",
        serverName: "Allowed",
        client: {
          fetchAgentHistory: vi.fn().mockResolvedValue(historyPage()),
          fetchAgentTimeline: vi.fn().mockResolvedValue(timelinePage()),
        },
      },
    ]);
    await catalog.refresh();
    expect(catalog.getSnapshot().entries.map((entry) => entry.serverId)).toEqual(["allowed"]);
    expect(catalog.getSnapshot().hosts.map((host) => host.status)).toEqual([
      "error",
      "offline",
      "ready",
    ]);
    expect(JSON.stringify(catalog.getSnapshot())).not.toContain("private path");
  });

  it("disposal cancels pagination and ignores a late response", async () => {
    let resolvePage: (page: ReturnType<typeof timelinePage>) => void = () => {};
    const client = {
      fetchAgentHistory: vi.fn().mockResolvedValue(historyPage()),
      fetchAgentTimeline: vi.fn(
        () =>
          new Promise<ReturnType<typeof timelinePage>>((resolve) => {
            resolvePage = resolve;
          }),
      ),
    };
    const catalog = createArtifactCatalog([{ serverId: "mac", serverName: "Mac", client }]);
    const run = catalog.refresh();
    await vi.waitFor(() => expect(client.fetchAgentTimeline).toHaveBeenCalledOnce());
    catalog.dispose();
    resolvePage(timelinePage(10, undefined, { hasOlder: true }));
    await run;
    expect(client.fetchAgentTimeline).toHaveBeenCalledOnce();
    expect(catalog.getSnapshot().entries).toEqual([]);
  });

  it("does not let an older refresh overwrite a new result", async () => {
    let finish: (page: ReturnType<typeof historyPage>) => void = () => {};
    const client = {
      fetchAgentHistory: vi
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              finish = resolve;
            }),
        )
        .mockResolvedValue(historyPage("new")),
      fetchAgentTimeline: vi.fn().mockResolvedValue(timelinePage()),
    };
    const catalog = createArtifactCatalog([{ serverId: "mac", serverName: "Mac", client }]);
    const old = catalog.refresh();
    await catalog.refresh();
    finish(historyPage("old"));
    await old;
    expect(catalog.getSnapshot().entries[0].agentId).toBe("new");
  });

  it("stops a repeated pagination cursor instead of looping or claiming a complete search", async () => {
    const client = {
      fetchAgentHistory: vi.fn().mockResolvedValue(historyPage()),
      fetchAgentTimeline: vi
        .fn()
        .mockResolvedValue(timelinePage(10, undefined, { hasOlder: true })),
    };
    const catalog = createArtifactCatalog([{ serverId: "mac", serverName: "Mac", client }]);
    await catalog.refresh();
    expect(client.fetchAgentTimeline).toHaveBeenCalledTimes(2);
    expect(catalog.getSnapshot().hosts[0].status).toBe("partial");
    expect(catalog.getSnapshot().entries).toHaveLength(1);
  });
});
