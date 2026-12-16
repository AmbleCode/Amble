import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { page, userEvent } from "vitest/browser";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { ViewerHome } from "./viewer-home";
import { ReceivedAppsScreen } from "./section";
import { SharedWithYouSection } from "./shared-with-you";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import type { ClientPreviewBridge } from "./contracts";
import { useAppLibraryPins, useAppLibraryRecents } from "./app-library-pins";

const fixture = vi.hoisted(() => ({
  mode: "dark",
  scale: 1,
  bridge: undefined as ClientPreviewBridge | undefined,
  ask: vi.fn(),
  push: vi.fn(),
}));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => window.innerWidth < 720,
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  getHostRuntimeStore: () => ({ getHosts: () => [] }),
  useHostRuntimeClient: () => null,
  useHostRuntimeSnapshot: () => null,
  useHostRuntimeIsConnected: () => false,
  useHostRuntimeConnectionStatus: () => "offline",
  useHostRuntimeLastError: () => null,
  useHosts: () => [],
  useHostRegistryLoaded: () => true,
  useHostRegistryStatus: () => "loaded",
  useHostRuntimeConnectionStatuses: () => new Map(),
  useHostRuntimeAgentDirectoryStatus: () => "loaded",
  useHostRuntimeIsDirectoryLoading: () => false,
  useHostMutations: () => ({}),
  getHostRuntimeConnectionStatusSince: () => null,
  isHostRuntimeConnected: () => false,
  isHostRuntimeDirectoryLoading: () => false,
}));
vi.mock("@/contexts/toast-context", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ copied: vi.fn(), error: vi.fn(), show: vi.fn() }),
}));
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn(async () => {}) }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
vi.mock("lucide-react-native", async () => await import("lucide-react"));
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet } = await import("react-native");
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => {
    const theme = fixture.mode === "dark" ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, size]) => [key, size * fixture.scale]),
      ),
    };
  };
  return {
    StyleSheet: {
      ...StyleSheet,
      create: (styles: object | ((theme: ReturnType<typeof current>) => Record<string, unknown>)) =>
        typeof styles === "function"
          ? new Proxy({}, { get: (_target, key: string) => styles(current())[key] })
          : styles,
    },
    useUnistyles: () => ({ theme: current(), rt: {} }),
    withUnistyles:
      (Component: React.ElementType) =>
      ({ uniProps, ...props }: { uniProps?: (theme: ReturnType<typeof current>) => object }) =>
        React.createElement(Component, { ...props, ...uniProps?.(current()) }),
  };
});

vi.mock("./shared-simulator", () => ({ SharedSimulator: () => null }));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: fixture.ask }));

vi.mock("./platform", () => ({ getClientPreviewBridge: () => fixture.bridge }));
vi.mock("expo-router", () => ({
  router: { push: fixture.push, replace: vi.fn(), navigate: vi.fn(), back: vi.fn() },
  useRouter: () => ({ push: fixture.push }),
  usePathname: () => "/viewer",
  useLocalSearchParams: () => ({}),
  useSegments: () => ["viewer"],
  useFocusEffect: (effect: () => () => void) => React.useEffect(effect, [effect]),
}));
vi.mock("@/desktop/browser/pane", () => ({ BrowserPane: () => null }));
vi.mock("@/desktop/browser/store", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  resolveBrowserRoutingMode: () => "host",
  useBrowserStore: {
    getState: () => ({
      createBrowser: () => "viewer",
      updateBrowser: vi.fn(),
      removeBrowser: vi.fn(),
    }),
  },
}));
vi.mock("@/features/app-development/app-preview", () => ({
  getStudioPreviewBridge: () => null,
  HostedRenderedViewer: () => null,
}));
function createBridge(
  connections: ClientPreviewBridge["connections"],
  forgetConnection: NonNullable<ClientPreviewBridge["forgetConnection"]>,
): ClientPreviewBridge {
  return {
    connections,
    forgetConnection,
    hostState: vi.fn(),
    approve: vi.fn(),
    revoke: vi.fn(),
    enroll: vi.fn(),
    open: vi.fn(),
    close: vi.fn(),
    state: vi.fn(),
  };
}
function forgetSurface(
  surface: string,
  api: ClientPreviewBridge,
  back: () => void,
  withInsets = false,
) {
  if (surface === "native") {
    const viewer = <ViewerHome bridge={api} onManage={noop} onBackToProjects={back} />;
    if (withInsets)
      return (
        <SafeAreaInsetsContext.Provider value={nativeInsets}>
          {viewer}
        </SafeAreaInsetsContext.Provider>
      );
    return viewer;
  }
  if (surface === "received") return <ReceivedAppsScreen onBackToProjects={back} />;
  return <SharedWithYouSection />;
}
function connectionId(index: number) {
  if (index === 0) return "manual";
  if (index === 1) return "account:other";
  return `sibling-${index}`;
}
function nextFrame() {
  return new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}
async function settledFrames() {
  await nextFrame();
  await nextFrame();
}

let root: Root;
let container: HTMLDivElement;
const nativeInsets = { top: 59, left: 0, right: 0, bottom: 34 };
const noop = () => {};
const OUT = "../../../../../../../output/v018-fixes-20261012/library";
beforeEach(async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.changeLanguage("en");
  fixture.mode = "dark";
  fixture.scale = 1;
  fixture.ask.mockReset();
  fixture.push.mockReset();
  useAppLibraryPins.setState({ pinnedConnectionIds: [] });
  useAppLibraryRecents.setState({ lastOpenedAt: {} });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  vi.unstubAllGlobals();
});
test.each([
  [1280, "received"],
  [390, "native"],
  [320, "library"],
] as const)("chosen local Forget is reachable and truthful at %i on %s", async (width, surface) => {
  await page.viewport(width, 1000);
  fixture.mode = width === 1280 ? "light" : "dark";
  let saved: Awaited<ReturnType<ClientPreviewBridge["connections"]>> = [
    { connectionId: "manual", label: "Revoked Coastal survey app", appOnly: true },
    { connectionId: "account:other", label: "Account app", appOnly: true },
    { connectionId: "owner:host", label: "Owner computer" },
  ];
  let persisted!: () => void;
  const api = createBridge(
    vi.fn(async () => saved),
    vi.fn(
      () =>
        new Promise<void>((resolve) => {
          persisted = () => {
            saved = saved.filter((app) => app.connectionId !== "manual");
            resolve();
          };
        }),
    ),
  );
  fixture.bridge = api;
  fixture.ask.mockResolvedValue(false);
  container = document.createElement("div");
  Object.assign(container.style, {
    width: `${width}px`,
    height: "1000px",
    display: "flex",
    flexDirection: "column",
    padding: "0",
    fontFamily: "sans-serif",
  });
  document.body.append(container);
  root = createRoot(container);
  const back = vi.fn();
  await act(async () => root.render(forgetSurface(surface, api, back, true)));
  const app = page.getByTestId("shared-app-manual-open");
  await expect.element(app).toBeVisible();
  await act(settledFrames);
  await page.getByTestId("shared-app-owner:host-menu").click();
  await expect.element(page.getByTestId("shared-app-owner:host-menu-pin")).toBeVisible();
  expect(page.getByTestId("shared-app-owner:host-menu-forget").query()).toBeNull();
  await userEvent.keyboard("{Escape}");
  await expect.element(page.getByTestId("shared-app-owner:host-menu-pin")).not.toBeInTheDocument();
  await page.getByTestId("shared-app-account:other-menu").click();
  await expect.element(page.getByTestId("shared-app-account:other-menu-pin")).toBeVisible();
  expect(page.getByTestId("shared-app-account:other-menu-forget").query()).toBeNull();
  await userEvent.keyboard("{Escape}");
  await expect
    .element(page.getByTestId("shared-app-account:other-menu-pin"))
    .not.toBeInTheDocument();
  await page.getByTestId("shared-app-manual-menu").click();
  await expect.element(page.getByTestId("shared-app-manual-menu-pin")).toBeVisible();
  await expect.element(page.getByTestId("shared-app-manual-menu-about")).toBeVisible();
  await expect
    .element(page.getByTestId("shared-app-manual-menu-forget"))
    .toHaveTextContent("Forget app on this device");
  await page.screenshot({ path: `${OUT}/forget-menu-${width}-${surface}.png` });
  await page.getByTestId("shared-app-manual-menu-forget").click();
  expect(api.forgetConnection).not.toHaveBeenCalled();
  await expect.element(app).toBeVisible();
  expect(fixture.ask).toHaveBeenCalledWith(
    expect.objectContaining({
      title: "Forget Revoked Coastal survey app on this device?",
      message: expect.stringContaining(
        "Host access, other apps and computer pairings stay unchanged",
      ),
    }),
  );
  fixture.ask.mockResolvedValue(true);
  await page.getByTestId("shared-app-manual-menu").click();
  await page.getByTestId("shared-app-manual-menu-forget").click();
  await expect.element(page.getByTestId("shared-app-manual-spinner")).toBeVisible();
  const sibling = page.getByTestId("shared-app-account:other-open");
  await act(async () => {
    (sibling.element() as HTMLElement).click();
    (sibling.element() as HTMLElement).focus();
    sibling.element().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
  expect(api.open).not.toHaveBeenCalled();
  expect(fixture.push).not.toHaveBeenCalled();
  await act(async () => {
    persisted();
  });
  await expect.element(app).not.toBeInTheDocument();
  await expect.element(sibling).toBeVisible();
  expect(api.forgetConnection).toHaveBeenCalledExactlyOnceWith("manual");
  expect(api.revoke).not.toHaveBeenCalled();
  expect(api.hostState).not.toHaveBeenCalled();
  expect(api.close).not.toHaveBeenCalled();
  await page.screenshot({ path: `${OUT}/forget-completed-${width}-${surface}.png` });
});

test.each([
  [1280, "received"],
  [390, "native"],
  [320, "library"],
] as const)(
  "completed Forget with failed owner refresh retains records and truthful recovery at %i on %s",
  async (width, surface) => {
    await page.viewport(width, 1000);
    fixture.mode = width === 1280 ? "light" : "dark";
    let saved: Awaited<ReturnType<ClientPreviewBridge["connections"]>> = Array.from(
      { length: 9 },
      (_, index) => ({
        connectionId: connectionId(index),
        label: index === 0 ? "Revoked App" : `App ${index}`,
        appOnly: true as const,
      }),
    );
    let unreadable = false;
    const api = createBridge(
      vi.fn(async () => {
        if (unreadable) throw new Error("private-saved-record");
        return saved;
      }),
      vi.fn(async (id) => {
        saved = saved.filter((app) => app.connectionId !== id);
        unreadable = true;
      }),
    );
    fixture.bridge = api;
    fixture.ask.mockResolvedValue(true);
    useAppLibraryPins.setState({ pinnedConnectionIds: ["account:other"] });
    container = document.createElement("div");
    Object.assign(container.style, {
      width: `${width}px`,
      height: "1000px",
      display: "flex",
      flexDirection: "column",
    });
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root.render(forgetSurface(surface, api, vi.fn())));
    await expect.element(page.getByTestId("shared-app-manual-menu")).toBeVisible();
    if (surface === "library") await page.getByText("See all (9)", { exact: true }).click();
    const query = page.getByRole("textbox", { name: "Search shared apps" });
    await query.fill("App");
    await page.getByTestId("shared-app-manual-menu").click();
    await page.getByTestId("shared-app-manual-menu-forget").click();
    const notice = page.getByTestId(
      surface === "library" ? "shared-with-you-forget-error" : "app-library-forget-error",
    );
    await expect
      .element(notice)
      .toHaveTextContent("The saved app was removed. Refresh the app list to update this view.");
    await expect.element(page.getByTestId("shared-app-manual-open")).not.toBeInTheDocument();
    await expect.element(page.getByTestId("shared-app-account:other-open")).toBeVisible();
    expect(useAppLibraryPins.getState().pinnedConnectionIds).toEqual(["account:other"]);
    expect((query.element() as HTMLInputElement).value).toBe("App");
    expect(saved).toHaveLength(8);
    expect(saved.some((app) => app.connectionId === "manual")).toBe(false);
    expect(api.forgetConnection).toHaveBeenCalledExactlyOnceWith("manual");
    expect(api.open).not.toHaveBeenCalled();
    expect(api.close).not.toHaveBeenCalled();
    expect(api.revoke).not.toHaveBeenCalled();
    expect(api.hostState).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain("private-saved-record");
    await page.screenshot({ path: `${OUT}/forget-refresh-failed-${width}-${surface}.png` });
  },
);
