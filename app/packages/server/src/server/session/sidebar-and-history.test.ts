import { beforeEach, describe, expect, it, vi } from "vitest";

const readUsageHistorySummary = vi.hoisted(() => vi.fn());
vi.mock("../../features/work-tracking/usage-history/index.js", () => ({
  readUsageHistorySummary,
}));

const { handleSidebarAndHistoryRequest } = await import("./sidebar-and-history");

describe("sidebar-and-history usage history routing", () => {
  beforeEach(() => {
    readUsageHistorySummary.mockReset();
  });

  it("answers a usage history request with the summary from the feature", async () => {
    const summary = {
      readAt: "now",
      resolution: "day",
      timeZone: "UTC",
      buckets: [],
      sources: [],
      pricing: { status: "fresh", fetchedAt: null, knownModels: 1 },
      scanDurationMs: 1,
    };
    readUsageHistorySummary.mockResolvedValue(summary);
    const emit = vi.fn();
    await handleSidebarAndHistoryRequest(
      {
        type: "usage.history.get.request",
        requestId: "r1",
        since: "2026-12-11T00:00:00.000Z",
        until: "2026-12-18T00:00:00.000Z",
        resolution: "day",
        timeZone: "UTC",
        refresh: true,
      },
      {
        paseoHome: "/host/home",
        listAgents: async () => [],
        emit,
        workspaceDirectories: async () => [],
      },
    );
    expect(readUsageHistorySummary).toHaveBeenCalledWith(
      "/host/home",
      {
        since: "2026-12-11T00:00:00.000Z",
        until: "2026-12-18T00:00:00.000Z",
        resolution: "day",
        timeZone: "UTC",
        refresh: true,
      },
      expect.any(Function),
    );
    expect(emit).toHaveBeenCalledWith({
      type: "usage.history.get.response",
      payload: { requestId: "r1", summary, error: null },
    });
  });

  it("returns the feature error without crashing the session", async () => {
    readUsageHistorySummary.mockRejectedValue(new Error("scan failed"));
    const emit = vi.fn();
    await handleSidebarAndHistoryRequest(
      {
        type: "usage.history.get.request",
        requestId: "r2",
        since: "2026-12-11T00:00:00.000Z",
        until: "2026-12-18T00:00:00.000Z",
        resolution: "hour",
        timeZone: "UTC",
      },
      {
        paseoHome: "/host/home",
        listAgents: async () => [],
        emit,
        workspaceDirectories: async () => [],
      },
    );
    expect(emit).toHaveBeenCalledWith({
      type: "usage.history.get.response",
      payload: { requestId: "r2", summary: null, error: "USAGE_HISTORY_READ_FAILED: scan failed" },
    });
  });
});
