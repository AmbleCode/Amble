/**
 * @vitest-environment jsdom
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { UsageReportEntry } from "./types";

const show = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ show }));

vi.mock("@/contexts/toast-api-context", () => ({ useOptionalToast: () => toast }));
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t }),
}));
vi.mock("./format", () => ({
  formatProviderUsageLabel: (_id: string, label: string) => label,
  formatRunsOutLabel: () => "runs out soon",
  formatRetryLabel: () => null,
  formatDeferredRetryLabel: () => null,
  formatAmount: () => "",
}));

const t = (_key: string, options?: { defaultValue?: string; percent?: number }) =>
  (options?.defaultValue ?? "").replace("{{percent}}", String(options?.percent));

import { useLowLimitWarning } from "./low-limit-warning";

const entry = (usedPct: number): UsageReportEntry => ({
  id: "account",
  account: {},
  fetchedAt: new Date().toISOString(),
  sourceId: "claude",
  sourceLabel: "Claude",
  report: {
    status: "available",
    windows: [
      {
        id: "weekly",
        label: "Weekly",
        usedPct,
        resetsAt: new Date(Date.now() + 3_600_000).toISOString(),
      },
    ],
  },
});

function Probe({ reports }: { reports: UsageReportEntry[] }) {
  useLowLimitWarning("host", reports);
  return null;
}

it("warns once when a limit gets close, not on every reading", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(<Probe reports={[entry(40)]} />));
  expect(show).not.toHaveBeenCalled();
  await act(async () => root.render(<Probe reports={[entry(95)]} />));
  await act(async () => root.render(<Probe reports={[entry(97)]} />));
  expect(show).toHaveBeenCalledOnce();
  expect(show.mock.calls[0]?.[0]).toBe("Claude Weekly: 5% left");
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});
