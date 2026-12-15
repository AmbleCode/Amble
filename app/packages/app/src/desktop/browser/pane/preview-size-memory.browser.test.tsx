import { createElement, type ElementType } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserPane } from "@/desktop/browser/pane/index.electron";
import { createFixedBrowserViewport, useBrowserStore } from "@/desktop/browser/store";

// Drives the desktop pane's real size picker and the real persisted browser store. The webview
// itself is Electron-only, so the proxy holds the pane before it attaches one.
vi.mock("@/constants/platform", async (original) => ({
  ...(await original<object>()),
  getIsElectron: () => true,
  isWeb: true,
}));
vi.mock("@/desktop/browser/proxy", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useHostBrowserProxy: () => ({
    kind: "connecting",
    partition: null,
    isRemoteHost: false,
    effectiveRoutingMode: "local",
  }),
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  getHostRuntimeStore: vi.fn(),
  useHostRuntimeSnapshot: () => null,
  useHostRuntimeIsConnected: () => true,
  useHosts: () => [],
  useHostRuntimeClient: () => null,
}));
vi.mock("@/features/verification/recorded-checks", () => ({
  useRecordedChecks: () => ({ available: false, disabledReason: null, open() {}, sheet: null }),
}));
vi.mock("@/contexts/toast-context", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ show: vi.fn(), error: vi.fn() }),
}));
vi.mock("expo-router", () => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn() },
  useLocalSearchParams: () => ({}),
  usePathname: () => "/",
  useSegments: () => [],
}));
vi.mock("@/navigation/settings-navigation", () => ({ openProjectSettings: vi.fn() }));
vi.mock("@/features/app-development/app-preview/diagnosis", () => ({
  useAppDiagnosis: () => ({ askAgent: vi.fn(), pending: false }),
}));
vi.mock("@/features/app-development/app-preview/presentation", () => ({
  useStudioExpansion: () => ({ expanded: false, toggle: vi.fn() }),
}));
// The pane's own slice of the barrel; the whole barrel cycles back into the pane.
vi.mock("@/features/app-development/app-preview", async () => ({
  ...(await import("@/features/app-development/app-preview/dimensions")),
  ...(await import("@/features/app-development/app-preview/device-sizes")),
  ...(await import("@/features/app-development/app-preview/verification")),
  ...(await import("@/features/app-development/app-preview/expanded-controls")),
  ...(await import("@/features/app-development/app-preview/presentation")),
}));
vi.mock("react-i18next", async (original) => ({
  ...(await original<typeof import("react-i18next")>()),
  useTranslation: () => ({
    t: (key: string) => (key === "workspace.browser.devices.responsive" ? "Responsive" : key),
  }),
}));
vi.mock("lucide-react-native", async () => await import("lucide-react"));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme: theme } = await import("@/styles/theme");
  const { useWindowDimensions } = await import("react-native");
  return {
    useUnistyles: () => ({
      theme,
      rt: { breakpoint: useWindowDimensions().width < 720 ? "sm" : "lg" },
    }),
    withUnistyles: (Component: ElementType) =>
      function Themed({ uniProps, ...props }: { uniProps?: (value: typeof theme) => object }) {
        return createElement(Component, { ...props, ...uniProps?.(theme) });
      },
    UnistylesRuntime: { themeName: "dark" },
    StyleSheet: {
      create: <T,>(styles: T | ((value: typeof theme) => T)) =>
        typeof styles === "function" ? (styles as (value: typeof theme) => T)(theme) : styles,
    },
  };
});

const container = document.createElement("div");
container.style.cssText = "display:flex; flex-direction:column; width:100%; height:600px";
document.body.append(container);
const root = createRoot(container);
const queryClient = new QueryClient();
// The preload bridge is what marks the renderer as the desktop app.
Object.assign(window, { ambleDesktop: {} });

afterEach(() => flushSync(() => root.render(null)));
afterAll(() => {
  root.unmount();
  container.remove();
  Reflect.deleteProperty(window, "ambleDesktop");
});

/** A new preview tab, with the phone size every one of them starts at. */
function openPreviewTab() {
  const store = useBrowserStore.getState();
  const browserId = store.createBrowser({ initialUrl: "about:blank" });
  store.setBrowserViewport(browserId, createFixedBrowserViewport(390, 844));
  return browserId;
}

function show(browserId: string, workspaceId: string) {
  const previewSize = { key: JSON.stringify(["host", workspaceId, ""]) };
  flushSync(() =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <BrowserPane
          key={browserId}
          browserId={browserId}
          serverId="host"
          workspaceId={workspaceId}
          cwd={null}
          previewSize={previewSize}
        />
      </QueryClientProvider>,
    ),
  );
}

const viewportOf = (browserId: string) =>
  useBrowserStore.getState().browsersById[browserId]?.viewport;

/** Quit and relaunch: only what reached storage comes back, and the old tab is gone. */
async function restart() {
  flushSync(() => root.render(null));
  await new Promise((resolve) => setTimeout(resolve, 50));
  const stored = (await AsyncStorage.getItem("workspace-browser-store"))!;
  useBrowserStore.setState({ browsersById: {}, previewSizesByKey: {} });
  await AsyncStorage.setItem("workspace-browser-store", stored);
  await useBrowserStore.persist.rehydrate();
  useBrowserStore.setState({ browsersById: {} });
}

test("the chosen size comes back for its workspace after a restart", async () => {
  await page.viewport(1200, 700);
  const first = openPreviewTab();
  show(first, "alpha");
  await page.getByTestId("studio-dimensions").click();
  await page.getByTestId("studio-preset-responsive").click();
  await expect.poll(() => viewportOf(first)).toEqual({ mode: "responsive" });

  await restart();
  const reopened = openPreviewTab();
  show(reopened, "alpha");
  await expect.poll(() => viewportOf(reopened)).toEqual({ mode: "responsive" });

  const other = openPreviewTab();
  show(other, "beta");
  await expect.poll(() => viewportOf(other)).toEqual({ mode: "fixed", width: 390, height: 844 });
});

test("a rotated custom size comes back as Custom, and a later change replaces it", async () => {
  await page.viewport(1200, 700);
  const first = openPreviewTab();
  show(first, "gamma");
  await page.getByTestId("studio-dimensions").click();
  await page.getByTestId("studio-custom-option").click();
  await page.getByTestId("studio-width").fill("500");
  await page.getByTestId("studio-height").fill("900");
  await page.getByTestId("studio-size-apply").click();
  await page.getByTestId("studio-rotate").click();
  await expect.poll(() => viewportOf(first)).toEqual({ mode: "fixed", width: 900, height: 500 });

  await restart();
  const reopened = openPreviewTab();
  show(reopened, "gamma");
  await expect.poll(() => viewportOf(reopened)).toEqual({ mode: "fixed", width: 900, height: 500 });
  await expect.element(page.getByTestId("studio-width")).toHaveValue("900");

  await page.getByTestId("studio-dimensions").click();
  await page.getByTestId("studio-preset-responsive").click();
  await restart();
  const changed = openPreviewTab();
  show(changed, "gamma");
  await expect.poll(() => viewportOf(changed)).toEqual({ mode: "responsive" });
});

test("an automation resize is not saved as the person's choice", async () => {
  const first = openPreviewTab();
  show(first, "delta");
  useBrowserStore.getState().setBrowserViewport(first, createFixedBrowserViewport(800, 600));
  const next = openPreviewTab();
  show(next, "delta");
  await expect.poll(() => viewportOf(next)).toEqual({ mode: "fixed", width: 390, height: 844 });
});

test("a chosen device comes back with its emulation after a restart", async () => {
  await page.viewport(1200, 700);
  const first = openPreviewTab();
  show(first, "epsilon");
  await page.getByTestId("studio-dimensions").click();
  await page.getByTestId("studio-device-search").fill("iPhone 16");
  await page.getByTestId("studio-preset-iphone-16").click();
  const device = { mode: "fixed", width: 393, height: 852 };
  await expect.poll(() => viewportOf(first)).toEqual(device);

  await restart();
  const reopened = openPreviewTab();
  show(reopened, "epsilon");
  await expect.poll(() => viewportOf(reopened)).toEqual(device);
  expect(useBrowserStore.getState().browsersById[reopened]?.deviceEmulationId).toBe("iphone-16");
});
