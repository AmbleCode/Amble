/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import WelcomeRoute from "@/app/welcome";
const state = vi.hoisted(() => ({
  hosts: [] as object[],
  manage: undefined as string | undefined,
  connections: vi.fn(),
}));
vi.mock("react-native", () => ({
  Platform: { OS: "android" },
  Text: ({ children }: React.PropsWithChildren) => <span>{children}</span>,
  View: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock("react-native-unistyles", () => ({ StyleSheet: { create: () => ({}) } }));
vi.mock("expo-router", () => ({
  Redirect: ({ href }: { href: string }) => <div>Redirect {href}</div>,
  useLocalSearchParams: () => ({ manage: state.manage }),
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => state.hosts,
  useHostRegistryLoaded: () => true,
}));
vi.mock("@/features/mobile-viewer/client-preview", () => ({
  getClientPreviewBridge: () => ({ connections: state.connections }),
}));
vi.mock("@/features/onboarding", () => ({
  useOnboardingProgress: () => ({ progress: { completed: true } }),
  OnboardingScreen: () => <div>Onboarding</div>,
}));
vi.mock("@/components/welcome-screen", () => ({
  WelcomeScreen: () => <div>Connection setup</div>,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({ children, onPress }: React.PropsWithChildren<{ onPress(): void }>) => (
    <button type="button" onClick={onPress}>
      {children}
    </button>
  ),
}));
beforeEach(() => {
  vi.stubGlobal("React", React);
  state.hosts = [];
  state.manage = undefined;
  state.connections.mockReset().mockResolvedValue([{ connectionId: "app" }]);
});
afterEach(cleanup);
it("loads saved apps before showing onboarding and routes a viewer-only startup", async () => {
  const view = render(<WelcomeRoute />);
  expect(view.queryByText("Connection setup")).toBeNull();
  expect(await view.findByText("Redirect /viewer")).toBeTruthy();
});
it("lets the user manage connections without immediately redirecting back", () => {
  state.manage = "1";
  const view = render(<WelcomeRoute />);
  expect(view.getByText("Connection setup")).toBeTruthy();
  expect(state.connections).not.toHaveBeenCalled();
});
it("keeps a saved-connection read failure visible and retries it", async () => {
  state.connections.mockRejectedValueOnce(new Error("secure storage"));
  const view = render(<WelcomeRoute />);
  expect(await view.findByText(/PREVIEW_CLIENT_FAILED/)).toBeTruthy();
  fireEvent.click(view.getByRole("button", { name: "Retry" }));
  expect(await view.findByText("Redirect /viewer")).toBeTruthy();
});
