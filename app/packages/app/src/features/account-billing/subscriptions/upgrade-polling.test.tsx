/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, render, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const bridge = vi.hoisted(() => ({ request: vi.fn(), billing: vi.fn() }));
vi.mock("@/features/account-billing/account", () => ({ getAccountBridge: () => bridge }));

import { RetainedPanelActivity } from "@/components/retained-panel";
import { useUpgrade } from "./upgrade";

function Reader() {
  const upgrade = useUpgrade();
  return <div data-testid="connected">{String(upgrade.connected)}</div>;
}

function Harness({ active }: { active: boolean }) {
  return (
    <RetainedPanelActivity active={active}>
      <Reader />
    </RetainedPanelActivity>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  bridge.request.mockReset();
  bridge.billing.mockReset();
  bridge.request.mockImplementation(async () => ({ phase: "connected", userId: "user" }));
  bridge.billing.mockImplementation(async () => ({ scope: "account", status: "free" }));
});
afterEach(() => {
  cleanup();
  delete window.paseoDesktop;
  vi.useRealTimers();
});

test("store billing still reads current membership but refuses all purchase mutations", async () => {
  window.paseoDesktop = { distribution: "mac-app-store-host" };
  bridge.billing.mockResolvedValue({
    scope: "account",
    status: "active",
    enabled: true,
    tier: "premium",
    interval: "month",
    code: null,
  });
  const { result } = renderHook(() => useUpgrade(bridge));
  await act(async () => {});
  expect(result.current.connected).toBe(true);
  expect(result.current.currentTier).toBe("premium");
  expect(result.current.available).toBe(false);
  await act(async () => {
    await result.current.checkout("ai");
    await result.current.upgrade("ai");
    await result.current.cancel();
    await result.current.redeem("fixture");
  });
  expect(bridge.billing).toHaveBeenCalledWith({ action: "status" });
  expect(bridge.billing.mock.calls.every(([input]) => input.action === "status")).toBe(true);
  expect(result.current.error).toBe("Purchases are unavailable in this edition.");
});

test("web account polling pauses while the retained membership panel is hidden and resumes", async () => {
  const statusReads = () =>
    bridge.request.mock.calls.filter(
      ([arg]) => (arg as { action?: string } | undefined)?.action === "status",
    ).length;

  const view = render(<Harness active />);
  await act(async () => {
    vi.advanceTimersByTime(5000);
  });
  const activeReads = statusReads();
  expect(activeReads).toBeGreaterThan(0);

  await act(async () => {
    view.rerender(<Harness active={false} />);
  });
  await act(async () => {
    vi.advanceTimersByTime(20_000);
  });
  expect(statusReads()).toBe(activeReads);

  await act(async () => {
    view.rerender(<Harness active />);
  });
  await act(async () => {
    vi.advanceTimersByTime(5000);
  });
  expect(statusReads()).toBeGreaterThan(activeReads);
});
