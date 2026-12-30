/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import WelcomeRoute from "./welcome";

vi.mock("@/features/first-launch", () => ({
  FirstLaunchAccountGate: ({ children }: React.PropsWithChildren) => (
    <div data-testid="account-choice">{children}</div>
  ),
}));

const fixture = vi.hoisted(() => ({
  os: "ios",
  loaded: true,
  hosts: [] as { serverId: string }[],
  manage: undefined as string | undefined,
  connections: vi.fn(),
}));

vi.mock("react-native", () => ({
  Platform: {
    get OS() {
      return fixture.os;
    },
  },
  Text: ({ children }: React.PropsWithChildren) => <span>{children}</span>,
  View: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock("react-native-unistyles", () => ({ StyleSheet: { create: () => ({}) } }));
vi.mock("expo-router", () => ({
  Redirect: ({ href }: { href: string }) => <div data-testid="redirect">{href}</div>,
  useLocalSearchParams: () => ({ manage: fixture.manage }),
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => fixture.hosts,
  useHostRegistryLoaded: () => fixture.loaded,
}));
vi.mock("@/features/mobile-viewer/client-preview", () => ({
  getClientPreviewBridge: () => ({ connections: fixture.connections }),
}));
vi.mock("@/features/onboarding", () => {
  throw new Error("Retired onboarding storage must not be needed to open Amble");
});
vi.mock("@/components/welcome-screen", () => ({ WelcomeScreen: () => <div>Connections</div> }));
vi.mock("@/components/ui/button", () => ({
  Button: ({ children, onPress }: React.PropsWithChildren<{ onPress?: () => void }>) => (
    <button type="button" onClick={onPress}>
      {children}
    </button>
  ),
}));

beforeEach(() => {
  vi.clearAllMocks();
  fixture.os = "ios";
  fixture.loaded = true;
  fixture.hosts = [];
  fixture.manage = undefined;
  fixture.connections.mockResolvedValue([]);
});
afterEach(cleanup);

test.each(["ios", "android", "web"])(
  "a fresh %s client opens the first-run welcome without setup storage",
  async (os) => {
    fixture.os = os;
    const view = render(<WelcomeRoute />);
    await waitFor(() => expect(view.getByText("Connections")).toBeTruthy());
    expect(view.queryByTestId("redirect")).toBeNull();
    expect(view.queryByText("Setup")).toBeNull();
    if (os === "web") expect(fixture.connections).not.toHaveBeenCalled();
  },
);

test("a native app-only client opens its restricted apps instead of the developer Library", async () => {
  fixture.connections.mockResolvedValue([{ connectionId: "shared-app" }]);
  const view = render(<WelcomeRoute />);
  await waitFor(() => expect(view.getByTestId("redirect").textContent).toBe("/viewer"));
  expect(view.queryByTestId("account-choice")).toBeNull();
});

test("waits for native saved connections before choosing a surface", () => {
  fixture.loaded = false;
  const view = render(<WelcomeRoute />);
  expect(view.getByText("Loading your apps...")).toBeTruthy();
  expect(view.queryByTestId("redirect")).toBeNull();
  expect(fixture.connections).not.toHaveBeenCalled();
});

test("a failed native app lookup stays recoverable and cannot fall through to the Library", async () => {
  fixture.connections.mockRejectedValueOnce(new Error("locked"));
  const view = render(<WelcomeRoute />);
  await waitFor(() => expect(view.getByText(/PREVIEW_CLIENT_FAILED/)).toBeTruthy());
  expect(view.queryByTestId("redirect")).toBeNull();
  fireEvent.click(view.getByText("Retry"));
  // The retry resolves to no shared apps: the first-run welcome stays in charge, and the client
  // is never sent to the developer Library on the strength of a failed lookup.
  await waitFor(() => expect(view.getByText("Connections")).toBeTruthy());
  expect(view.queryByTestId("redirect")).toBeNull();
  expect(fixture.connections).toHaveBeenCalledTimes(2);
});

test("explicit connection management remains reachable without starting setup", () => {
  fixture.manage = "1";
  const view = render(<WelcomeRoute />);
  expect(view.getByText("Connections")).toBeTruthy();
  expect(fixture.connections).not.toHaveBeenCalled();
  expect(view.queryByTestId("redirect")).toBeNull();
});

test("opening the old welcome route with a saved computer returns to the Library", () => {
  fixture.hosts = [{ serverId: "saved-computer" }];
  const view = render(<WelcomeRoute />);
  expect(view.getByTestId("redirect").textContent).toBe("/open-project");
  expect(fixture.connections).not.toHaveBeenCalled();
});
