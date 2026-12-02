import { describe, expect, it } from "vitest";
import {
  EMPTY_DRAWER_STATE,
  filterUsageReports,
  groupUsageReports,
  orderReportsByProvider,
  summarizeAccount,
  toggleDrawer,
} from "./overview-model";
import type { UsageReportEntry } from "./types";

function entry(sourceId: string, account: string, sourceLabel = sourceId): UsageReportEntry {
  return {
    id: `${sourceId}:${account}`,
    account: { label: account },
    fetchedAt: "2026-01-01T00:00:00.000Z",
    sourceId,
    sourceLabel,
    report: { status: "available", windows: [] },
  };
}

describe("groupUsageReports", () => {
  it("groups every account of a provider and keeps first-seen provider order", () => {
    const reports = [
      entry("codex", "a@x.com", "Codex"),
      entry("claude", "c@x.com", "Claude"),
      entry("codex", "b@x.com", "Codex"),
    ];
    const groups = groupUsageReports(reports);
    expect(groups.map((group) => group.sourceId)).toEqual(["codex", "claude"]);
    expect(groups[0]?.label).toBe("Codex");
    expect(groups[0]?.reports.map((report) => report.id)).toEqual([
      "codex:a@x.com",
      "codex:b@x.com",
    ]);
    expect(groups[1]?.reports).toHaveLength(1);
  });

  it("yields one group per report when every provider has a single account", () => {
    const groups = groupUsageReports([entry("codex", "a"), entry("claude", "b")]);
    expect(groups.map((group) => group.reports.length)).toEqual([1, 1]);
  });

  it("returns nothing for no reports and never drops or merges entries", () => {
    expect(groupUsageReports([])).toEqual([]);
    const reports = [entry("a", "1"), entry("a", "1b"), entry("b", "2")];
    expect(groupUsageReports(reports).flatMap((group) => group.reports)).toHaveLength(3);
  });
});

describe("orderReportsByProvider", () => {
  it("makes accounts of one provider adjacent without reordering within a provider", () => {
    const ordered = orderReportsByProvider([entry("a", "1"), entry("b", "2"), entry("a", "3")]);
    expect(ordered.map((report) => report.id)).toEqual(["a:1", "a:3", "b:2"]);
  });
});

describe("summarizeAccount", () => {
  function withWindows(
    windows: { id: string; label: string; usedPct?: number; remainingPct?: number }[],
    sourceId = "codex",
  ): UsageReportEntry {
    return {
      ...entry(sourceId, "a"),
      report: { status: "available", windows } as UsageReportEntry["report"],
    };
  }

  it("reports the tightest weekly window as percent remaining", () => {
    const summary = summarizeAccount(
      withWindows([
        { id: "session", label: "Session", usedPct: 99 },
        { id: "weekly", label: "Weekly", usedPct: 40 },
        { id: "weekly-opus", label: "Weekly Opus", remainingPct: 25 },
      ]),
    );
    expect(summary).toEqual({ kind: "weekly", percent: 25 });
  });

  it("derives remaining from used and rounds", () => {
    expect(
      summarizeAccount(withWindows([{ id: "weekly", label: "Weekly", usedPct: 33.4 }])),
    ).toEqual({ kind: "weekly", percent: 67 });
  });

  it("clamps out-of-range values", () => {
    expect(
      summarizeAccount(withWindows([{ id: "weekly", label: "Weekly", usedPct: 130 }])),
    ).toEqual({ kind: "weekly", percent: 0 });
  });

  it("is unavailable rather than inventing a number without a weekly percentage", () => {
    expect(
      summarizeAccount(withWindows([{ id: "session", label: "Session", usedPct: 10 }])),
    ).toEqual({ kind: "unavailable" });
    expect(summarizeAccount(withWindows([{ id: "weekly", label: "Weekly" }]))).toEqual({
      kind: "unavailable",
    });
    expect(summarizeAccount(withWindows([]))).toEqual({ kind: "unavailable" });
  });

  it("gives a retired hosted source no special monthly summary", () => {
    expect(
      summarizeAccount(
        withWindows([{ id: "month", label: "Monthly", remainingPct: 62 }], "amble-ai"),
      ),
    ).toEqual({ kind: "unavailable" });
  });

  it("maps error and unavailable reports", () => {
    const base = entry("codex", "a");
    expect(summarizeAccount({ ...base, report: { status: "error" } as never })).toEqual({
      kind: "failed",
    });
    expect(summarizeAccount({ ...base, report: { status: "unavailable" } as never })).toEqual({
      kind: "unavailable",
    });
  });
});

describe("drawer state", () => {
  it("toggles by report id and remembers visited drawers", () => {
    const open = toggleDrawer(EMPTY_DRAWER_STATE, "codex:a");
    expect(open.expanded.has("codex:a")).toBe(true);
    const closed = toggleDrawer(open, "codex:a");
    expect(closed.expanded.has("codex:a")).toBe(false);
    expect(closed.visited.has("codex:a")).toBe(true);
    expect(EMPTY_DRAWER_STATE.expanded.size).toBe(0);
  });

  it("is unaffected by a refresh that replaces report entries with the same ids", () => {
    const state = toggleDrawer(EMPTY_DRAWER_STATE, "codex:a");
    const refreshed = groupUsageReports([entry("codex", "a"), entry("codex", "b")]);
    expect(refreshed[0]?.reports.some((report) => state.expanded.has(report.id))).toBe(true);
  });
});

describe("filterUsageReports", () => {
  const ok = {
    ...entry("codex", "ok@x.com", "Codex"),
    report: {
      status: "available" as const,
      windows: [{ id: "weekly", label: "Weekly", usedPct: 20 }],
    },
  } as unknown as UsageReportEntry;
  const failed = {
    ...entry("claude", "bad@x.com", "Claude"),
    report: { status: "error" as const, message: "x" },
  } as unknown as UsageReportEntry;
  const silent = entry("opencode", "quiet", "OpenCode Go");
  const all = [ok, failed, silent];

  it("keeps everything for an empty query", () => {
    expect(filterUsageReports(all, "  ")).toEqual(all);
  });

  it("matches provider, account and id case-insensitively", () => {
    expect(filterUsageReports(all, "CODEX")).toEqual([ok]);
    expect(filterUsageReports(all, "bad@")).toEqual([failed]);
    expect(filterUsageReports(all, "nothing")).toEqual([]);
  });
});
