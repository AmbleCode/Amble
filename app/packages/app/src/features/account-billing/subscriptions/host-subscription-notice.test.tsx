/** @vitest-environment jsdom */
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { HostSubscriptionNoticeView, hostSubscriptionNotice } from "./host-subscription-notice";

vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => [],
  useHostRuntimeIsConnected: () => false,
}));
vi.mock("@/hooks/use-visible-host-scope", () => ({ useVisibleHostScope: () => ({ hosts: [] }) }));
vi.mock("./upgrade", () => ({
  useUpgrade: () => ({ known: true, connected: false, currentTier: null }),
}));

const base = {
  hostName: "Main PC",
  hostTier: "free" as const,
  connected: true,
  developerAccess: true,
  account: { known: true, connected: true, currentTier: "ai" as const },
};
afterEach(cleanup);

test("a paid device account leaves the host Free and names where sign-in is required", () => {
  const notice = hostSubscriptionNotice(base);
  expect(notice?.title).toBe("Main PC uses Free");
  expect(notice?.description).toContain("Sign in there with a subscribed account");
  expect(notice?.description).toContain("doesn’t change the computer’s plan");
});
test("a signed-out Owner/Developer client inherits the connected host's verified plan", () => {
  const notice = hostSubscriptionNotice({
    ...base,
    hostTier: "ai",
    account: { known: true, connected: false, currentTier: null },
  });
  expect(notice?.title).toBe("Main PC provides Amble Pro access");
  expect(notice?.description).toContain("even when you’re signed out on this device");
  expect(notice?.description).toContain("connection permissions still apply");
});
test("a host with a lower verified plan explains the mismatch without using the phone tier as its plan", () => {
  const notice = hostSubscriptionNotice({ ...base, hostTier: "premium" });
  expect(notice?.title).toBe("Main PC uses Amble Premium");
  expect(notice?.description).toContain("Your account on this device has Amble Pro");
  expect(hostSubscriptionNotice({ ...base, hostTier: "ai" })).toBeNull();
});
test("offline, old-host, loading and app-only states never claim inherited paid access", () => {
  for (const patch of [{ connected: false }, { hostTier: null }, { developerAccess: false }])
    expect(hostSubscriptionNotice({ ...base, ...patch })).toBeNull();
  expect(
    hostSubscriptionNotice({
      ...base,
      hostTier: "ai",
      account: { known: false, connected: false, currentTier: null },
    }),
  ).toBeNull();
});
test("switching hosts or losing its tier retires the previous notice", () => {
  const view = render(<HostSubscriptionNoticeView {...base} />);
  expect(view.getByTestId("host-subscription-notice").textContent).toContain("Main PC uses Free");
  view.rerender(<HostSubscriptionNoticeView {...base} hostName="Laptop" hostTier="premium" />);
  expect(view.getByTestId("host-subscription-notice").textContent).toContain(
    "Laptop uses Amble Premium",
  );
  expect(view.queryByText("Main PC uses Free")).toBeNull();
  view.rerender(<HostSubscriptionNoticeView {...base} hostTier={null} />);
  expect(view.queryByTestId("host-subscription-notice")).toBeNull();
});
