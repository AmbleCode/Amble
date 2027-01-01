/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import Index from "./index";

const fixture = vi.hoisted(() => ({
  hosts: [{ serverId: "host" }],
  invitation: false,
  starting: false,
  givenUp: false,
  setup: false,
  projects: "other" as "pending" | "none" | "other",
  selection: null as { serverId: string; workspaceId: string } | null,
}));
vi.mock("@/features/navigation/start-screen", () => ({
  useStartProjects: () => fixture.projects,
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
    isWaitingForSetup: fixture.setup,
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
  useLastWorkspaceSelection: () => fixture.selection,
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
    setup: false,
    projects: "other",
    selection: null,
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
test("no projects opens the Projects page", () => {
  fixture.projects = "none";
  const view = render(<Index />);
  expect(view.getByTestId("redirect").textContent).toBe("/open-project");
});
test("a saved workspace is still restored when no project is listed", () => {
  fixture.projects = "none";
  fixture.selection = { serverId: "host", workspaceId: "chat" };
  const view = render(<Index />);
  expect(view.getByTestId("redirect").textContent).toBe("/h/host");
});
test("links and Welcome come first when no project is listed", () => {
  fixture.projects = "none";
  fixture.invitation = true;
  expect(render(<Index />).getByTestId("redirect").textContent).toBe("/invitation");
  cleanup();
  fixture.invitation = false;
  fixture.hosts = [];
  fixture.givenUp = true;
  expect(render(<Index />).getByTestId("redirect").textContent).toBe("/welcome");
});
test("waits for the computers to answer, then gives up on the usual start page", () => {
  vi.useFakeTimers();
  fixture.projects = "pending";
  const view = render(<Index />);
  expect(view.queryByTestId("redirect")).toBeNull();
  act(() => vi.advanceTimersByTime(3_000));
  expect(view.getByTestId("redirect").textContent).toBe("/h/host");
  vi.useRealTimers();
});
test("an undecided setup sheet still holds the splash", () => {
  fixture.projects = "none";
  fixture.setup = true;
  expect(render(<Index />).queryByTestId("redirect")).toBeNull();
});
