import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  entries: undefined as ProviderSnapshotEntry[] | undefined,
  supportsSnapshot: true,
  error: null as string | null,
  list: vi.fn(),
  refetch: vi.fn(),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => client,
  useHostRuntimeIsConnected: () => true,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({ sessions: { host: { serverInfo: { features: { providerUsageList: true } } } } }),
}));
vi.mock("@/hooks/use-providers-snapshot", () => ({
  useProvidersSnapshot: () => ({ ...fixture, refetchIfStale: fixture.refetch }),
}));
import { useProviderUsage } from "./use-provider-usage";

const client = { listProviderUsage: fixture.list };
let root: Root;
let container: HTMLDivElement;
let queries: QueryClient;
let usage: ReturnType<typeof useProviderUsage>;
function Harness() {
  usage = useProviderUsage("host");
  return null;
}
const mount = () =>
  act(async () =>
    root.render(
      <QueryClientProvider client={queries}>
        <Harness />
      </QueryClientProvider>,
    ),
  );
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.entries = undefined;
  fixture.supportsSnapshot = true;
  fixture.error = null;
  fixture.refetch.mockReset();
  fixture.list.mockReset().mockResolvedValue({
    fetchedAt: "2026-10-02T00:00:00Z",
    providers: ["claude", "codex"].map((providerId) => ({
      providerId,
      displayName: providerId,
      status: "unavailable",
      planLabel: null,
      windows: [],
    })),
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  queries.clear();
  vi.unstubAllGlobals();
});

it("waits for selections and reapplies toggles to cached usage without another quota fetch", async () => {
  await mount();
  await vi.waitFor(() => expect(fixture.list).toHaveBeenCalledOnce());
  expect(usage.view.kind).toBe("loading");
  fixture.entries = [{ provider: "codex", enabled: true, status: "unavailable" }];
  await mount();
  await vi.waitFor(() =>
    expect(usage.view).toMatchObject({
      kind: "ready",
      payload: { providers: [{ providerId: "codex" }] },
    }),
  );
  fixture.entries = [{ provider: "codex", enabled: false, status: "unavailable" }];
  await mount();
  expect(usage.view).toMatchObject({ kind: "ready", payload: { providers: [] } });
  expect(fixture.list).toHaveBeenCalledOnce();
});

it("shows selection failure and refreshes both existing query owners on retry", async () => {
  fixture.error = "Provider selections unavailable";
  await mount();
  expect(usage.view).toEqual({ kind: "error", message: fixture.error });
  await act(async () => usage.refresh());
  expect(fixture.refetch).toHaveBeenCalledOnce();
});

it("preserves usage for older hosts without provider selections", async () => {
  fixture.supportsSnapshot = false;
  await mount();
  await vi.waitFor(() =>
    expect(usage.view).toMatchObject({
      kind: "ready",
      payload: { providers: [{ providerId: "claude" }, { providerId: "codex" }] },
    }),
  );
});
