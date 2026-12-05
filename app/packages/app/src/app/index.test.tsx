/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import Index from "./index";

const fixture = vi.hoisted(() => ({
  hosts: [{ serverId: "host" }],
  invitation: false,
  starting: false,
  givenUp: false,
}));
vi.mock("expo-router", () => ({
  usePathname: () => "/",
  useLocalSearchParams: () => ({}),
  Redirect: ({ href }: { href: string }) => <div data-testid="redirect">{href}</div>,
}));
vi.mock("./_layout", () => ({
  useEarliestOnlineHostServerId: () => (fixture.hosts.length > 0 ? "host" : null),
  useHostRuntimeBootstrapState: () => ({
    startupBlocker: { kind: fixture.starting ? "managed-daemon-starting" : "none" },
    hasGivenUpWaitingForHost: fixture.givenUp,
    isWaitingForHost: !fixture.givenUp,
    isWaitingForSetup: false,
  }),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => fixture.hosts,
  useHostRegistryStatus: () => "ready",
}));
vi.mock("@/stores/session-store-hooks", () => ({
  useHasHydratedWorkspaces: () => true,
  useWorkspaceExists: () => true,
}));
vi.mock("@/stores/navigation-active-workspace-store", () => ({
  useLastWorkspaceSelection: () => null,
  useIsLastWorkspaceSelectionHydrated: () => true,
}));
vi.mock("@/desktop/daemon/desktop-daemon", () => ({ shouldUseDesktopDaemon: () => true }));
vi.mock("@/screens/startup-splash-screen", () => ({
  StartupSplashScreen: () => <div>Startup</div>,
}));
vi.mock("@/features/pairing/invitation-link/relay-link", () => ({
  readRelayFragment: () => "",
  relayLandingHref: () => "/invitation",
  parseRelayLinkParam: () =>
    fixture.invitation
      ? { status: "valid", invitation: { fragment: "opaque" } }
      : { status: "none" },
}));
beforeEach(() =>
  Object.assign(fixture, {
    hosts: [{ serverId: "host" }],
    invitation: false,
    starting: false,
    givenUp: false,
  }),
);
afterEach(cleanup);
test("a pending invitation is resolved before the saved-host destination", () => {
  fixture.invitation = true;
  const view = render(<Index />);
  expect(view.getByTestId("redirect").textContent).toBe("/invitation");
  expect(view.queryByText("Startup")).toBeNull();
});
test("after startup the existing host destination remains in charge", () => {
  const view = render(<Index />);
  expect(view.getByTestId("redirect").textContent).toContain("host");
});
test("invitations take precedence over the first-launch offer", () => {
  fixture.invitation = true;
  fixture.hosts = [];
  const view = render(<Index />);
  expect(view.getByTestId("redirect").textContent).toBe("/invitation");
});
test("clients without a host wait out discovery before opening Welcome", () => {
  fixture.hosts = [];
  const waiting = render(<Index />);
  expect(waiting.getByText("Startup")).toBeTruthy();
  expect(waiting.queryByTestId("redirect")).toBeNull();
  fixture.givenUp = true;
  waiting.rerender(<Index />);
  expect(waiting.getByTestId("redirect").textContent).toBe("/welcome");
});
test("the offer does not cover host startup or error recovery", () => {
  fixture.starting = true;
  const view = render(<Index />);
  expect(view.getByText("Startup")).toBeTruthy();
  expect(view.queryByTestId("redirect")).toBeNull();
});
