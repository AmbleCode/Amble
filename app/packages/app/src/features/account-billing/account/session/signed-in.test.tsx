/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { providersSnapshotQueryKey, useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { buildSelectableProviderSelectorProviders } from "@/provider-selection/provider-selection";
import { useAccountSignedIn } from "./signed-in";

const fixture = vi.hoisted(() => ({
  generation: 0,
  available: true,
  request: vi.fn(),
  listeners: new Set<() => void>(),
}));
vi.mock("@/features/account-billing/account/runtime", () => ({
  getAccountBridge: () => (fixture.available ? { request: fixture.request } : undefined),
  getAccountSessionGeneration: () => fixture.generation,
}));
vi.mock("@/features/account-billing/account/session-events", () => ({
  subscribeAccountSession: (listener: () => void) => {
    fixture.listeners.add(listener);
    return () => fixture.listeners.delete(listener);
  },
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => undefined,
  useHostRuntimeIsConnected: () => false,
}));
vi.mock("@/stores/session-store", () => ({ useSessionStore: () => false }));

let client: QueryClient;
function Reader() {
  const signedIn = useAccountSignedIn();
  return <span data-testid="signed-in">{String(signedIn)}</span>;
}
function Harness({ active = true }: { active?: boolean }) {
  return (
    <QueryClientProvider client={client}>
      <RetainedPanelActivity active={active}>
        <Reader />
      </RetainedPanelActivity>
    </QueryClientProvider>
  );
}
beforeEach(() => {
  fixture.generation = 0;
  fixture.available = true;
  fixture.request.mockReset().mockResolvedValue({ phase: "signed-out", userId: null });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => {
  cleanup();
  client.clear();
  vi.useRealTimers();
});
const connected = { phase: "connected", userId: "11111111-1111-4111-8111-111111111111" };
function retire() {
  fixture.generation++;
  for (const listener of fixture.listeners) listener();
}

test.each(["signed-out", "signing-in", "unavailable", "unconfigured"])(
  "%s does not make Free visible",
  async (phase) => {
    fixture.request.mockResolvedValue({ phase, userId: null });
    const view = render(<Harness />);
    await waitFor(() => expect(fixture.request).toHaveBeenCalled());
    expect(view.getByTestId("signed-in").textContent).toBe("false");
  },
);
test("an account is enough without a billing bridge, paid plan, or connected host", async () => {
  fixture.request.mockResolvedValue(connected);
  const view = render(<Harness />);
  await waitFor(() => expect(view.getByTestId("signed-in").textContent).toBe("true"));
  expect(fixture.request.mock.calls).toEqual([[{ action: "status" }]]);
});
test("sign-out retires cached eligibility immediately, before a new status read completes", async () => {
  fixture.request.mockResolvedValue(connected);
  const view = render(<Harness />);
  await waitFor(() => expect(view.getByTestId("signed-in").textContent).toBe("true"));
  fixture.request.mockImplementation(() => new Promise(() => {}));
  act(retire);
  expect(view.getByTestId("signed-in").textContent).toBe("false");
});
test("a late connected reply from the old account cannot restore eligibility", async () => {
  let finish!: (value: unknown) => void;
  fixture.request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const view = render(<Harness />);
  await waitFor(() => expect(fixture.request).toHaveBeenCalledOnce());
  act(retire);
  await act(async () => {
    finish(connected);
  });
  await waitFor(() => expect(fixture.request).toHaveBeenCalledTimes(2));
  expect(view.getByTestId("signed-in").textContent).toBe("false");
});
test("missing account bridge hides Free without a status request", () => {
  fixture.available = false;
  const view = render(<Harness />);
  expect(view.getByTestId("signed-in").textContent).toBe("false");
  expect(fixture.request).not.toHaveBeenCalled();
});
test("failed account status does not keep an earlier connected result visible", async () => {
  fixture.request.mockResolvedValue(connected);
  const view = render(<Harness />);
  await waitFor(() => expect(view.getByTestId("signed-in").textContent).toBe("true"));
  fixture.request.mockRejectedValue(new Error("Account offline"));
  await act(async () => {
    await client.invalidateQueries({ queryKey: ["account-signed-in"] });
  });
  await waitFor(() => expect(view.getByTestId("signed-in").textContent).toBe("false"));
});
test("hidden retained panels stop account polling and resume a current read", async () => {
  vi.useFakeTimers();
  fixture.request.mockResolvedValue(connected);
  const view = render(<Harness />);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10);
  });
  const reads = fixture.request.mock.calls.length;
  expect(reads).toBe(1);
  view.rerender(<Harness active={false} />);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(20_000);
  });
  expect(fixture.request.mock.calls.length).toBe(reads);
  view.rerender(<Harness />);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10);
  });
  expect(fixture.request.mock.calls.length).toBe(reads + 1);
});

test("the shared model hook never offers an older host's hosted provider, signed in or not", async () => {
  const entries = [
    {
      provider: "amble-ai",
      label: "Amble AI",
      managed: true,
      enabled: true,
      status: "ready",
      models: [
        { provider: "amble-ai", id: "paid-vendor", label: "Paid", isDefault: true },
        {
          provider: "amble-ai",
          id: "amble-free",
          label: "Amble Free",
          metadata: { ambleFree: true },
        },
      ],
    },
    {
      provider: "opencode",
      label: "OpenCode",
      enabled: true,
      status: "ready",
      models: [{ provider: "opencode", id: "local-model", label: "Local model", isDefault: true }],
    },
  ];
  const key = providersSnapshotQueryKey("remote");
  client.setQueryData(key, { entries });
  function Models() {
    const { entries: visible } = useProvidersSnapshot("remote");
    const providers = buildSelectableProviderSelectorProviders(visible, {
      selectedProvider: null,
    });
    return (
      <div>
        {providers.flatMap((provider) =>
          provider.modelSelection.kind === "models"
            ? provider.modelSelection.rows.map((row) => (
                <span key={row.favoriteKey}>{row.modelLabel}</span>
              ))
            : [],
        )}
      </div>
    );
  }
  const view = render(
    <QueryClientProvider client={client}>
      <Models />
    </QueryClientProvider>,
  );
  expect(view.getByText("Local model")).toBeTruthy();
  expect(view.queryByText("Amble Free")).toBeNull();
  expect(view.queryByText("Paid")).toBeNull();
  expect(view.queryByText("Amble AI")).toBeNull();
  // The cached catalog itself is untouched; only the presentation drops hosted providers.
  expect(client.getQueryData(key)).toEqual({ entries });
});
