/** @vitest-environment jsdom */
import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AccountUsage } from "@getpaseo/protocol/account-usage";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { usageFixture } from "../account-usage/fixtures";
import { AccountSubscriptionSummary } from "./account-subscription";

const fixture = vi.hoisted(() => ({ generation: 0, reader: vi.fn() }));
vi.mock("@/features/account-billing/account", () => ({
  getAccountSessionGeneration: () => fixture.generation,
}));
vi.mock("../account-usage/transport", () => ({ readAccountUsage: fixture.reader }));
// Keep the real query owner without loading the unrelated native usage UI.
vi.mock("@/features/account-billing/account-usage", async () => import("../account-usage/query"));

beforeEach(() => {
  fixture.generation = 0;
  fixture.reader.mockReset();
});
afterEach(cleanup);

const accountA = "11111111-1111-4111-8111-111111111111";
const accountB = "22222222-2222-4222-8222-222222222222";

function setup(
  accountIdentity: string | null,
  active = true,
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  const surface = (identity: string | null, visible = true) => (
    <QueryClientProvider client={client}>
      <RetainedPanelActivity active={visible}>
        <AccountSubscriptionSummary key={identity} accountIdentity={identity} />
      </RetainedPanelActivity>
    </QueryClientProvider>
  );
  const view = render(surface(accountIdentity, active));
  return {
    ...view,
    client,
    change: (identity: string | null, visible = true) => view.rerender(surface(identity, visible)),
  };
}

test.each([
  ["free", "Free"],
  ["premium", "Amble Premium"],
  ["ai", "Amble Pro"],
  ["business", "Amble Business"],
] as const)("shows the signed-in account's verified %s tier", async (tier, name) => {
  fixture.reader.mockResolvedValue({ ...usageFixture(accountA), tier });
  const view = setup(accountA);
  await waitFor(() => expect(view.getByTestId("account-subscription-tier").textContent).toBe(name));
  expect(fixture.reader).toHaveBeenCalledWith(accountA, expect.any(AbortSignal));
});

test("loading, failure and a foreign-account report never claim a tier", async () => {
  let resolve!: (value: AccountUsage) => void;
  fixture.reader.mockReturnValue(
    new Promise<AccountUsage>((done) => {
      resolve = done;
    }),
  );
  const view = setup(accountA);
  expect(view.queryByTestId("account-subscription")).toBeNull();
  await act(async () => resolve(usageFixture(accountB)));
  expect(view.queryByTestId("account-subscription")).toBeNull();
  fixture.reader.mockRejectedValue(new Error("ACCOUNT_AUTH_REQUIRED"));
  await act(async () => {
    await view.client.refetchQueries({ queryKey: ["account-usage"] });
  });
  expect(view.queryByTestId("account-subscription")).toBeNull();
});

test("account switches discard a late paid report and sign-out clears the badge", async () => {
  let resolve!: (value: AccountUsage) => void;
  fixture.reader.mockImplementation((id: string) =>
    id === accountA
      ? new Promise<AccountUsage>((done) => {
          resolve = done;
        })
      : Promise.resolve({ ...usageFixture(accountB), tier: "free" }),
  );
  const view = setup(accountA);
  fixture.generation += 1;
  view.change(accountB);
  await waitFor(() =>
    expect(view.getByTestId("account-subscription-tier").textContent).toBe("Free"),
  );
  await act(async () => resolve(usageFixture(accountA)));
  expect(view.getByTestId("account-subscription-tier").textContent).toBe("Free");
  view.change(null);
  expect(view.queryByTestId("account-subscription")).toBeNull();
});

test("a new session for the same account waits for its own verified report", async () => {
  fixture.reader.mockResolvedValue(usageFixture(accountA));
  const view = setup(accountA);
  await waitFor(() =>
    expect(view.getByTestId("account-subscription-tier").textContent).toBe("Amble Pro"),
  );
  fixture.generation += 1;
  fixture.reader.mockReturnValue(new Promise<AccountUsage>(() => {}));
  view.change(accountA);
  expect(view.queryByTestId("account-subscription")).toBeNull();
});

test("a failed refresh hides the old verified tier", async () => {
  fixture.reader.mockResolvedValue(usageFixture(accountA));
  const view = setup(accountA);
  await waitFor(() =>
    expect(view.getByTestId("account-subscription-tier").textContent).toBe("Amble Pro"),
  );
  fixture.reader.mockRejectedValue(new Error("ACCOUNT_REQUEST_FAILED"));
  await act(async () => {
    await view.client.refetchQueries({ queryKey: ["account-usage"] });
  });
  await waitFor(() => expect(view.queryByTestId("account-subscription")).toBeNull());
});

test("hidden and signed-out summaries do not read; becoming visible retains the normal refresh policy", async () => {
  fixture.reader.mockResolvedValue(usageFixture(accountA));
  const view = setup(accountA, false);
  expect(fixture.reader).not.toHaveBeenCalled();
  view.change(null);
  expect(fixture.reader).not.toHaveBeenCalled();
  view.client.setQueryData(["account-usage", accountA, fixture.generation], usageFixture(accountA));
  view.change(accountA);
  await waitFor(() =>
    expect(view.getByTestId("account-subscription-tier").textContent).toBe("Amble Pro"),
  );
  expect(fixture.reader).toHaveBeenCalledTimes(1);
});

test("concurrent account summaries share one authenticated query", async () => {
  let resolve!: (value: AccountUsage) => void;
  fixture.reader.mockReturnValue(
    new Promise<AccountUsage>((done) => {
      resolve = done;
    }),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <AccountSubscriptionSummary accountIdentity={accountA} />
      <AccountSubscriptionSummary accountIdentity={accountA} />
    </QueryClientProvider>,
  );
  expect(fixture.reader).toHaveBeenCalledTimes(1);
  await act(async () => resolve(usageFixture(accountA)));
  await waitFor(() => expect(view.getAllByTestId("account-subscription-tier")).toHaveLength(2));
  expect(fixture.reader).toHaveBeenCalledTimes(1);
});

test("opening Account replaces recently cached Free with the server's Pro tier automatically", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(["account-usage", accountA, fixture.generation], {
    ...usageFixture(accountA),
    tier: "free",
  });
  fixture.reader.mockResolvedValue({ ...usageFixture(accountA), tier: "premium" });
  const view = setup(accountA, true, client);
  await waitFor(() =>
    expect(view.getByTestId("account-subscription-tier").textContent).toBe("Amble Premium"),
  );
  expect(fixture.reader).toHaveBeenCalledTimes(1);
});

test("returning to retained Account refreshes a recent Free result without pressing Refresh", async () => {
  fixture.reader.mockResolvedValue({ ...usageFixture(accountA), tier: "free" });
  const view = setup(accountA);
  await waitFor(() =>
    expect(view.getByTestId("account-subscription-tier").textContent).toBe("Free"),
  );
  view.change(accountA, false);
  fixture.reader.mockResolvedValue({ ...usageFixture(accountA), tier: "premium" });
  view.change(accountA, true);
  await waitFor(() =>
    expect(view.getByTestId("account-subscription-tier").textContent).toBe("Amble Premium"),
  );
  expect(fixture.reader).toHaveBeenCalledTimes(2);
});
