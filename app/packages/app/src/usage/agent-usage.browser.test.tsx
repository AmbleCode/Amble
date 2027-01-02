import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { UsageReportEntry } from "./types";

const fixture = vi.hoisted(() => ({
  connected: true,
  supported: true,
  scopeKey: "scope-a" as string | undefined,
  listUsageReports: vi.fn(),
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../test-stubs/host-runtime")),
  getHostRuntimeStore: () => ({
    getClient: () => ({
      listUsageReports: fixture.listUsageReports,
    }),
  }),
  useHostRuntimeIsConnected: () => fixture.connected,
  useHostRuntimeClient: () => null,
  useHostRuntimeConnectionStatuses: () => new Map([["host", "online"]]),
  useHosts: () => [{ serverId: "host", label: "Test computer" }],
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: {
        host: {
          serverInfo: { features: { usageSources: fixture.supported } },
          agents: new Map([["agent", { usageScopeKey: fixture.scopeKey }]]),
        },
      },
    }),
}));
import { useAgentUsageDetails } from "./queries";

let root: Root;
let container: HTMLDivElement;
let client: QueryClient;
let agentId: string;
function report(id: string): UsageReportEntry {
  return {
    id,
    sourceId: "codex",
    sourceLabel: "Codex",
    account: { label: id },
    fetchedAt: new Date().toISOString(),
    report: {
      status: "available",
      windows: [{ id: "session", label: "Session", usedPct: 42, summary: true }],
    },
  };
}
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.connected = true;
  fixture.supported = true;
  fixture.scopeKey = "scope-a";
  fixture.listUsageReports.mockReset().mockResolvedValue({ reports: [report("codex:active-key")] });
  agentId = "agent";
  detailsEnabled = true;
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

let details: ReturnType<typeof useAgentUsageDetails>;
let detailsEnabled = true;
function DetailsHarness() {
  details = useAgentUsageDetails("host", agentId, detailsEnabled);
  return null;
}
const mountDetails = (open = true) =>
  act(async () =>
    root.render(
      <QueryClientProvider client={client}>{open ? <DetailsHarness /> : null}</QueryClientProvider>,
    ),
  );
const detailIds = () => (details.kind === "ready" ? details.reports.map((entry) => entry.id) : []);

it("context-only unsubscribes without unmounting the meter and rejects late reports", async () => {
  detailsEnabled = false;
  await mountDetails();
  expect(fixture.listUsageReports).not.toHaveBeenCalled();
  detailsEnabled = true;
  let complete!: (value: { reports: UsageReportEntry[] }) => void;
  fixture.listUsageReports.mockReturnValueOnce(
    new Promise((resolve) => {
      complete = resolve;
    }),
  );
  await mountDetails();
  await vi.waitFor(() => expect(fixture.listUsageReports).toHaveBeenCalledOnce());
  const update = fixture.listUsageReports.mock.calls[0][1];
  detailsEnabled = false;
  await mountDetails();
  await act(async () => {
    update(report("codex:retired"));
    complete({ reports: [report("codex:retired")] });
  });
  await vi.waitFor(() =>
    expect(
      client.getQueriesData({ queryKey: ["usage", "host", "agent"] }).filter(([, data]) => data),
    ).toEqual([]),
  );
  detailsEnabled = true;
  fixture.listUsageReports.mockResolvedValue({ reports: [report("codex:fresh")] });
  await mountDetails();
  await vi.waitFor(() => expect(detailIds()).toEqual(["codex:fresh"]));
});

it("leaves a disabled usage source out of the agent's details", async () => {
  fixture.listUsageReports.mockResolvedValue({
    reports: [report("codex:on"), { ...report("codex:off"), defaultEnabled: false }],
  });
  await mountDetails();
  await vi.waitFor(() => expect(detailIds()).toEqual(["codex:on"]));
});

it("streams exact-session reports while open and never populates the host-wide list", async () => {
  let complete!: (value: { reports: UsageReportEntry[] }) => void;
  fixture.listUsageReports.mockReturnValueOnce(
    new Promise((resolve) => {
      complete = resolve;
    }),
  );
  await mountDetails();
  await vi.waitFor(() => expect(fixture.listUsageReports).toHaveBeenCalledOnce());
  const [request, update] = fixture.listUsageReports.mock.calls[0];
  expect(request).toEqual({ agentId: "agent", forceRefresh: false });
  const first = report("codex:private");
  await act(async () => update(first));
  await vi.waitFor(() => expect(detailIds()).toEqual([first.id]));
  expect(client.getQueryData(["usage", "host", "reports"])).toBeUndefined();
  await act(async () => complete({ reports: [first, report("other:private")] }));
  await vi.waitFor(() => expect(detailIds()).toEqual([first.id, "other:private"]));
});

it("closing details discards the scope and ignores late reports before a fresh reopen", async () => {
  let complete!: (value: { reports: UsageReportEntry[] }) => void;
  fixture.listUsageReports.mockReturnValueOnce(
    new Promise((resolve) => {
      complete = resolve;
    }),
  );
  await mountDetails();
  await vi.waitFor(() => expect(fixture.listUsageReports).toHaveBeenCalledOnce());
  const update = fixture.listUsageReports.mock.calls[0][1];
  await mountDetails(false);
  await act(async () => {
    update(report("codex:old-login"));
    complete({ reports: [report("codex:old-login")] });
  });
  await vi.waitFor(() =>
    expect(
      client.getQueriesData({ queryKey: ["usage", "host", "agent"] }).filter(([, data]) => data),
    ).toEqual([]),
  );
  fixture.listUsageReports.mockResolvedValue({ reports: [report("codex:new-login")] });
  await mountDetails();
  await vi.waitFor(() => expect(detailIds()).toEqual(["codex:new-login"]));
  expect(fixture.listUsageReports).toHaveBeenCalledTimes(2);
});

it("an open detail follows a rotated usage scope without borrowing the old account", async () => {
  await mountDetails();
  await vi.waitFor(() => expect(detailIds()).toEqual(["codex:active-key"]));
  fixture.scopeKey = "scope-b";
  fixture.listUsageReports.mockResolvedValue({ reports: [report("next:account")] });
  await mountDetails();
  await vi.waitFor(() => expect(detailIds()).toEqual(["next:account"]));
  expect(fixture.listUsageReports).toHaveBeenCalledTimes(2);
});
