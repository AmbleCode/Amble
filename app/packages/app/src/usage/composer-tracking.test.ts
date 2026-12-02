import { expect, it } from "vitest";
import { composerAccountUsage, isWindowTracked } from "./composer-tracking";
import type { AgentUsageView } from "./model";
import type { UsageReportEntry, UsageWindow } from "./types";

function ready(windows: UsageWindow[], sourceId = "codex"): AgentUsageView {
  return {
    kind: "ready",
    reports: [
      {
        id: `${sourceId}:exact`,
        sourceId,
        sourceLabel: sourceId,
        account: {},
        fetchedAt: new Date().toISOString(),
        report: { status: "available", windows },
      },
    ],
  };
}

it("defaults to weekly and explicitly tracks the selected window's used percentage", () => {
  const view = ready([
    { id: "five_hour", label: "5-hour", remainingPct: 7 },
    { id: "weekly", label: "Weekly", usedPct: 12 },
  ]);
  expect(composerAccountUsage(view, {}).percentage).toBe(12);
  expect(composerAccountUsage(view, { codex: "five_hour" })).toEqual({
    percentage: 93,
    accessibilityLabel: "codex 5-hour account AI usage: 93% used",
  });
});

it("keeps source choices separate and uses only the currently resolved account", () => {
  const selected = { codex: "five_hour", claude: "weekly_sonnet" };
  expect(
    composerAccountUsage(ready([{ id: "five_hour", label: "5-hour", usedPct: 27 }]), selected)
      .percentage,
  ).toBe(27);
  expect(
    composerAccountUsage(ready([{ id: "five_hour", label: "5-hour", usedPct: 84 }]), selected)
      .percentage,
  ).toBe(84);
  expect(
    composerAccountUsage(
      ready([{ id: "weekly_sonnet", label: "Sonnet", usedPct: 42 }], "claude"),
      selected,
    ).percentage,
  ).toBe(42);
});

it("does not substitute weekly or a headline when the selected window disappears", () => {
  expect(
    composerAccountUsage(ready([{ id: "weekly", label: "Weekly", usedPct: 12, summary: true }]), {
      codex: "five_hour",
    }).percentage,
  ).toBeNull();
});

it.each([0, 100, null, NaN, Infinity])(
  "retains zero and rejects unavailable/nonfinite readings (%s)",
  (usedPct) => {
    expect(
      composerAccountUsage(ready([{ id: "five_hour", label: "5-hour", usedPct }]), {
        codex: "five_hour",
      }).percentage,
    ).toBe(Number.isFinite(usedPct) ? usedPct : null);
  },
);

it("keeps loading, denied, offline and unsupported usage unknown", () => {
  const reports: UsageReportEntry[] = [
    {
      id: "codex:exact",
      sourceId: "codex",
      sourceLabel: "Codex",
      account: {},
      fetchedAt: new Date().toISOString(),
      report: { status: "error", error: "Denied" },
    },
  ];
  for (const view of [
    { kind: "none" },
    { kind: "loading" },
    { kind: "error", message: "Offline" },
    { kind: "ready", reports },
  ] as AgentUsageView[]) {
    expect(composerAccountUsage(view, { codex: "five_hour" }).percentage).toBeNull();
  }
});

it("marks the chosen usage window as tracked, and none while the context is tracked", () => {
  const tracking = { contextSelected: false, windows: { codex: "five_hour" } };
  expect(isWindowTracked(tracking, "codex", "five_hour")).toBe(true);
  expect(isWindowTracked(tracking, "codex", "weekly")).toBe(false);
  // A source with no choice tracks its weekly window; another source is unaffected.
  expect(isWindowTracked(tracking, "claude", "weekly")).toBe(true);
  expect(isWindowTracked({ ...tracking, contextSelected: true }, "codex", "five_hour")).toBe(false);
});
