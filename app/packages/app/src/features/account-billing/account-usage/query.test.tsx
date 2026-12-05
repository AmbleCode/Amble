/** @vitest-environment jsdom */
import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AccountUsage } from "@getpaseo/protocol/account-usage";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { usageFixture } from "./fixtures";
import { refreshAccountUsage, useAccountUsage } from "./query";

const fixture = vi.hoisted(() => ({
  generation: 0,
  reader: vi.fn(),
  listeners: new Set<(state: string) => void>(),
}));
vi.mock("react-native", () => ({
  Platform: { OS: "ios" },
  StyleSheet: { create: (styles: unknown) => styles },
  AppState: {
    currentState: "active",
    addEventListener: (_event: string, listener: (state: string) => void) => {
      fixture.listeners.add(listener);
      return { remove: () => fixture.listeners.delete(listener) };
    },
  },
}));
vi.mock("@/features/account-billing/account", () => ({
  getAccountSessionGeneration: () => fixture.generation,
}));
vi.mock("./transport", () => ({ readAccountUsage: fixture.reader }));
const account = "11111111-1111-4111-8111-111111111111";
beforeEach(() => {
  fixture.generation = 0;
  fixture.reader.mockReset();
});
afterEach(cleanup);

function Summary() {
  const query = useAccountUsage(account);
  return <span data-testid="tier">{query.isError ? "unavailable" : query.data?.tier}</span>;
}
function setup(active = true, concurrent = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const surface = (visible: boolean) => (
    <QueryClientProvider client={client}>
      <RetainedPanelActivity active={visible}>
        <Summary />
        {concurrent ? <Summary /> : null}
      </RetainedPanelActivity>
    </QueryClientProvider>
  );
  const view = render(surface(active));
  return { ...view, client, visible: (visible: boolean) => view.rerender(surface(visible)) };
}

test("foreground return refreshes one shared native account read and removes wake listeners when hidden", async () => {
  fixture.reader.mockResolvedValue({ ...usageFixture(account), tier: "free" });
  const view = setup(true, true);
  await waitFor(() =>
    expect(view.getAllByTestId("tier").map((node) => node.textContent)).toEqual(["free", "free"]),
  );
  expect(fixture.reader).toHaveBeenCalledTimes(1);
  fixture.reader.mockResolvedValue({ ...usageFixture(account), tier: "premium" });
  await act(async () => {
    for (const listener of fixture.listeners) listener("background");
    for (const listener of fixture.listeners) listener("active");
  });
  await waitFor(() =>
    expect(view.getAllByTestId("tier").map((node) => node.textContent)).toEqual([
      "premium",
      "premium",
    ]),
  );
  expect(fixture.reader).toHaveBeenCalledTimes(2);
  view.visible(false);
  expect(fixture.listeners.size).toBe(0);
});

test("post-verification refresh retires an in-flight Free read before requesting the current tier", async () => {
  let resolveOld!: (report: AccountUsage) => void;
  fixture.reader.mockReturnValueOnce(
    new Promise<AccountUsage>((resolve) => {
      resolveOld = resolve;
    }),
  );
  const view = setup();
  fixture.reader.mockResolvedValue({ ...usageFixture(account), tier: "premium" });
  await act(async () => refreshAccountUsage(view.client, account, fixture.generation));
  await waitFor(() => expect(view.getByTestId("tier").textContent).toBe("premium"));
  await act(async () => resolveOld({ ...usageFixture(account), tier: "free" }));
  expect(view.getByTestId("tier").textContent).toBe("premium");
  expect(fixture.reader).toHaveBeenCalledTimes(2);
});

test("a retired generation cannot invalidate the current account read", async () => {
  const view = setup(false);
  const cancel = vi.spyOn(view.client, "cancelQueries");
  const invalidate = vi.spyOn(view.client, "invalidateQueries");
  fixture.generation = 1;
  await refreshAccountUsage(view.client, account, 0);
  expect(cancel).not.toHaveBeenCalled();
  expect(invalidate).not.toHaveBeenCalled();
  expect(fixture.reader).not.toHaveBeenCalled();
});
