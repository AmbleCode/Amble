import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { UsageHistorySummary } from "@getpaseo/protocol/usage-history";
import { i18n } from "@/i18n/i18next";

const fixture = vi.hoisted(() => ({
  supported: true,
  connected: true,
  getUsageHistory: vi.fn(),
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => ({
    getUsageHistory: fixture.getUsageHistory,
  }),
  useHostRuntimeIsConnected: () => fixture.connected,
}));
vi.mock("@/runtime/host-features", () => ({
  useHostFeature: () => fixture.supported,
}));

import { UsageHistoryPanel } from "./usage-history-panel";

const summary: UsageHistorySummary = {
  readAt: "2026-12-18T00:00:00.000Z",
  resolution: "day",
  timeZone: "UTC",
  buckets: [
    {
      bucket: "2026-12-17",
      provider: "claude",
      model: "claude-opus-5-5",
      totals: {
        uncachedInputTokens: 1_000_000,
        cachedInputTokens: 0,
        cacheCreationTokens: 0,
        outputTokens: 1_000_000,
        reasoningTokens: 0,
      },
      costUsd: 30,
      categoryCostUsd: { input: 5, cacheRead: 0, cacheWrite: 0, output: 25 },
      cacheSavingsUsd: 1.5,
      records: 1,
      unpricedRecords: 0,
    },
    {
      bucket: "2026-12-16",
      provider: "codex",
      model: "gpt-6.2-sol",
      totals: {
        uncachedInputTokens: 2_000_000,
        cachedInputTokens: 0,
        cacheCreationTokens: 0,
        outputTokens: 0,
        reasoningTokens: 0,
      },
      costUsd: 2,
      categoryCostUsd: { input: 2, cacheRead: 0, cacheWrite: 0, output: 0 },
      cacheSavingsUsd: 0.9,
      records: 1,
      unpricedRecords: 0,
    },
  ],
  sources: [
    { provider: "claude", status: "ok", sessions: 1, scannedFiles: 1, message: null },
    { provider: "codex", status: "ok", sessions: 1, scannedFiles: 1, message: null },
  ],
  pricing: { status: "fresh", fetchedAt: null, knownModels: 3 },
  scanDurationMs: 10,
};

let root: Root;
let container: HTMLDivElement;
let client: QueryClient;

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.changeLanguage("en");
  fixture.supported = true;
  fixture.connected = true;
  fixture.getUsageHistory.mockReset().mockResolvedValue(summary);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  client.clear();
  vi.unstubAllGlobals();
});

const mount = () =>
  act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <UsageHistoryPanel serverId="host" />
      </QueryClientProvider>,
    ),
  );

it("shows estimated usage totals, models and the estimate note from the host summary", async () => {
  await mount();
  await vi.waitFor(() => expect(container.textContent).toContain("claude-opus-5-5"));
  expect(container.textContent).toContain("$32.00");
  expect(container.textContent).toContain("4.0M");
  expect(container.textContent).toContain("$2.40");
  expect(container.textContent).toContain("gpt-6.2-sol");
  expect(container.textContent).toContain("Claude Code");
  expect(container.textContent).toContain("Codex");
  expect(container.textContent).toContain("not a bill");
});

it("offers history only when the host advertises it and refreshes on demand", async () => {
  fixture.supported = false;
  await mount();
  expect(container.textContent).toContain("Update this host");
  expect(fixture.getUsageHistory).not.toHaveBeenCalled();

  fixture.supported = true;
  await mount();
  await vi.waitFor(() => expect(fixture.getUsageHistory).toHaveBeenCalledOnce());
  await vi.waitFor(() => expect(container.textContent).toContain("Refresh"));
  const refresh = Array.from(container.querySelectorAll('[role="button"]')).find((element) =>
    element.textContent?.includes("Refresh"),
  ) as HTMLElement | undefined;
  expect(refresh).toBeTruthy();
  await act(async () => refresh!.click());
  await vi.waitFor(() => expect(fixture.getUsageHistory).toHaveBeenCalledTimes(2));
  expect(fixture.getUsageHistory.mock.calls[1]?.[0]).toMatchObject({ refresh: true });
});

it("shows an honest empty state when the range has no records", async () => {
  fixture.getUsageHistory.mockResolvedValue({
    ...summary,
    buckets: [],
    sources: [],
  });
  await mount();
  await vi.waitFor(() => expect(container.textContent).toContain("No usage found in this range"));
  expect(container.textContent).not.toContain("claude-opus-5-5");
});
