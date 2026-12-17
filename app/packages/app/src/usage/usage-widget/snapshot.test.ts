// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, test } from "vitest";
import type { UsageReportEntry, UsageWindow } from "../types";
import {
  buildUsageWidgetSnapshot,
  USAGE_WIDGET_MAX_PROVIDERS,
  USAGE_WIDGET_MAX_WINDOWS,
  USAGE_WIDGET_SCHEMA_VERSION,
} from "./snapshot";

function report(
  id: string,
  sourceLabel: string,
  windows: UsageWindow[],
  overrides: Partial<UsageReportEntry> = {},
): UsageReportEntry {
  return {
    id,
    account: { label: "person@example.com" },
    fetchedAt: "2026-12-17T10:00:00Z",
    sourceId: id,
    sourceLabel,
    report: { status: "available", planLabel: "Pro", windows },
    ...overrides,
  } as UsageReportEntry;
}

describe("Plan limits widget snapshot", () => {
  test("keeps available windows from the first providers in display order", () => {
    const snapshot = buildUsageWidgetSnapshot({
      serverId: "host/a",
      hostLabel: " Main PC ",
      now: 1765965600000,
      reports: [
        report("claude:work", "Claude", [
          {
            id: "session",
            label: "5-hour session",
            shortLabel: "5h",
            usedPct: 24,
            resetsAt: "2026-12-17T15:00:00Z",
          },
          { id: "weekly", label: "Weekly", usedPct: null, remainingPct: 40, resetsAt: null },
          { id: "model", label: "Sonnet", usedPct: 130 },
          { id: "extra", label: "Extra", usedPct: 10 },
        ]),
        report("codex", "Codex", [{ id: "weekly", label: "Weekly", usedPct: 80 }]),
        report("third", "Third", [{ id: "weekly", label: "Weekly", usedPct: 5 }]),
      ],
    });

    expect(snapshot.schemaVersion).toBe(USAGE_WIDGET_SCHEMA_VERSION);
    expect(snapshot.updatedAtMs).toBe(1765965600000);
    expect(snapshot.serverId).toBe("host/a");
    expect(snapshot.hostLabel).toBe("Main PC");
    expect(snapshot.link).toBe("amble:///settings/hosts/host%2Fa/usage");
    expect(snapshot.providers).toHaveLength(USAGE_WIDGET_MAX_PROVIDERS);
    expect(snapshot.providers[0]).toEqual({
      id: "claude:work",
      title: "Claude",
      account: "person@example.com",
      planLabel: "Pro",
      windows: [
        {
          id: "session",
          label: "5h",
          usedPct: 24,
          resetsAtMs: Date.parse("2026-12-17T15:00:00Z"),
        },
        { id: "weekly", label: "Weekly", usedPct: 60, resetsAtMs: null },
        { id: "model", label: "Sonnet", usedPct: 100, resetsAtMs: null },
      ],
    });
    expect(snapshot.providers[0]?.windows).toHaveLength(USAGE_WIDGET_MAX_WINDOWS);
    expect(snapshot.providers[1]?.id).toBe("codex");
  });

  test("leaves out providers whose report is not available or has no usable windows", () => {
    const snapshot = buildUsageWidgetSnapshot({
      serverId: "host",
      reports: [
        {
          ...report("offline", "Offline", []),
          report: { status: "unavailable", windows: [] } as unknown as UsageReportEntry["report"],
        },
        report("empty", "Empty", [{ id: "w", label: "Weekly" }]),
        report("no-account", "Ready", [], {
          account: { label: "" },
          report: {
            status: "available",
            planLabel: null,
            windows: [{ id: "w", label: "Weekly", usedPct: 0 }],
          } as unknown as UsageReportEntry["report"],
        }),
      ],
    });

    expect(snapshot.hostLabel).toBeNull();
    expect(snapshot.providers).toHaveLength(1);
    expect(snapshot.providers[0]).toMatchObject({
      id: "no-account",
      account: null,
      planLabel: null,
      windows: [{ id: "w", label: "Weekly", usedPct: 0, resetsAtMs: null }],
    });
  });
});
