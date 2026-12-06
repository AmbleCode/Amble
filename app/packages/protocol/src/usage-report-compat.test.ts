import { expect, test } from "vitest";
import { z } from "zod";
import {
  UsageListReportsResponseMessageSchema,
  UsageReportSchema,
  UsageReportWireSchema,
  normalizeUsageReportWire,
  toUsageReportWire,
  type UsageReport,
} from "./messages.js";
import { validateWSOutboundMessage } from "./validation/ws-outbound.js";

// Frozen previous-modern report contract from snapshot e244409; all statuses
// require windows and unavailable/error reports have no structured problem.
const PreviousReportSchema = z.object({
  status: z.enum(["available", "unavailable", "error"]),
  planLabel: z.string().optional(),
  windows: z.array(
    z.object({ id: z.string(), label: z.string(), headline: z.boolean().optional() }),
  ),
  balances: z.array(z.unknown()).optional(),
  details: z.array(z.unknown()).optional(),
  error: z.string().optional(),
});
const entry = {
  id: "claude:work",
  sourceId: "claude",
  sourceLabel: "Claude",
  account: { label: "Work" },
  fetchedAt: "2026-10-02T00:00:00.000Z",
};

function frame(report: unknown) {
  return {
    type: "session",
    message: {
      type: "usage.list_reports.response",
      payload: { requestId: "usage", reports: [{ ...entry, report }] },
    },
  };
}

test.each([
  { status: "available", windows: [{ id: "weekly", label: "Weekly", headline: true }] },
  { status: "unavailable", windows: [], error: "Sign in again" },
  { status: "error", windows: [], error: "Provider unavailable" },
  { status: "error", windows: [] },
] as const)("new client accepts and normalizes previous-modern $status reports", (report) => {
  expect(PreviousReportSchema.safeParse(report).success).toBe(true);
  expect(validateWSOutboundMessage(frame(report)).success).toBe(true);
  const parsed = UsageListReportsResponseMessageSchema.parse(frame(report).message);
  const normalized = normalizeUsageReportWire(parsed.payload.reports[0]!.report);
  expect(UsageReportSchema.safeParse(normalized).success).toBe(true);
  expect(normalized.status).toBe(report.status);
  if (normalized.status === "available") expect(normalized.windows[0]?.summary).toBe(true);
  if (normalized.status === "unavailable")
    expect(normalized.problem).toEqual({ kind: "no_quota", detail: "Sign in again" });
  if (normalized.status === "error")
    expect(normalized.error).toBe("error" in report ? report.error : "");
});

test.each<UsageReport>([
  { status: "available", windows: [{ id: "weekly", label: "Weekly", summary: true }] },
  { status: "unavailable", problem: { kind: "no_quota", detail: "No quota" } },
  {
    status: "unavailable",
    problem: { kind: "rejected", status: 401, refreshedBy: "claude login" },
  },
  { status: "unavailable", problem: { kind: "expired", expiresAt: "2026-10-01T00:00:00Z" } },
  { status: "error", error: "Provider unavailable" },
])("new host emits prior-client-compatible $status reports", (report) => {
  const wire = toUsageReportWire(report);
  expect(PreviousReportSchema.safeParse(wire).success).toBe(true);
  expect(validateWSOutboundMessage(frame(wire)).success).toBe(true);
  expect(normalizeUsageReportWire(UsageReportWireSchema.parse(wire))).toMatchObject(report);
  if (wire.status !== "available") {
    expect(wire.windows).toEqual([]);
    expect(wire.error?.length).toBeGreaterThan(0);
  } else expect(wire.windows[0]?.headline).toBe(true);
});

test("not_fetched is an additive wire value that 0.2.3 reports never carry", () => {
  const report = { status: "not_fetched" as const, windows: [] };
  // The new wire schema and validator accept it.
  expect(UsageReportWireSchema.safeParse(report).success).toBe(true);
  expect(validateWSOutboundMessage(frame(report)).success).toBe(true);
  expect(normalizeUsageReportWire(UsageReportWireSchema.parse(report))).toEqual({
    status: "not_fetched",
  });
  // The frozen 0.2.3 report schema has no such status, so a 0.2.3 host never sent one and
  // every 0.2.3-shaped report above still validates unchanged.
  expect(PreviousReportSchema.safeParse(report).success).toBe(false);
});

test("a 0.2.3-shaped report round-trips unchanged through the new wire schema", () => {
  const previous = { status: "available" as const, windows: [{ id: "weekly", label: "Weekly" }] };
  const parsed = UsageReportWireSchema.parse(previous);
  expect(parsed).toEqual(previous);
  expect(validateWSOutboundMessage(frame(parsed)).success).toBe(true);
});

test("explicit summary wins over retained headline when reading older metadata", () => {
  const report = normalizeUsageReportWire({
    status: "available",
    windows: [{ id: "weekly", label: "Weekly", summary: false, headline: true }],
  });
  expect(report.status === "available" && report.windows[0]?.summary).toBe(false);
});

test("outbound summary precedence gives previous clients the same intended headline", () => {
  const wire = toUsageReportWire({
    status: "available",
    windows: [
      { id: "weekly", label: "Weekly", summary: false, headline: true },
      { id: "daily", label: "Daily", summary: true, headline: false },
      { id: "legacy", label: "Legacy", headline: true },
    ],
  });
  expect(wire.windows.map((window) => window.headline)).toEqual([false, true, true]);
  expect(PreviousReportSchema.parse(wire).windows.map((window) => window.headline)).toEqual([
    false,
    true,
    true,
  ]);
});
