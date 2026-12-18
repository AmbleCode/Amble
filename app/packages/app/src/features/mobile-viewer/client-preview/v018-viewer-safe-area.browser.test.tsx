import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { page } from "vitest/browser";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { ViewerHome } from "./viewer-home";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import type { ClientPreviewBridge } from "./contracts";

const fixture = vi.hoisted(() => ({ mode: "dark", scale: 1 }));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  isCompactBreakpoint: (breakpoint?: string) => breakpoint === "xs" || breakpoint === "sm",
  useIsCompactFormFactor: () => window.innerWidth < 720,
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  getHostRuntimeStore: () => ({ getHosts: () => [] }),
  useHosts: () => [],
  useHostRuntimeClient: () => null,
  useHostRuntimeIsConnected: () => false,
  useHostRuntimeSnapshot: () => null,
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
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: vi.fn(async () => false) }));
const OUT = "../../../../../../../output/v018-fixes-20261012/library";
let root: Root;
let container: HTMLDivElement;
beforeEach(async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.changeLanguage("en");
  fixture.mode = "dark";
  fixture.scale = 1;
});
afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  vi.unstubAllGlobals();
});
function bridge(): ClientPreviewBridge {
  return {
    connections: vi.fn(async () => [
      { connectionId: "manual", label: "Coastal survey notes", appOnly: true as const },
    ]),
    forgetConnection: vi.fn(),
    hostState: vi.fn(),
    approve: vi.fn(),
    revoke: vi.fn(),
    enroll: vi.fn(),
    open: vi.fn(),
    close: vi.fn(),
    state: vi.fn(),
  };
}
test.each([
  [390, 59, 0, 0, 34, "dark", 1],
  [320, 44, 0, 0, 34, "light", 1.5],
  [844, 0, 59, 59, 21, "dark", 1],
  [1280, 0, 0, 0, 0, "light", 1],
] as const)(
  "Your apps stays inside safe bounds %i top %i left %i right %i bottom %i %s scale %s",
  async (width, top, left, right, bottom, mode, scale) => {
    fixture.mode = mode;
    fixture.scale = scale;
    await page.viewport(width, 900);
    container = document.createElement("div");
    Object.assign(container.style, {
      width: `${width}px`,
      height: "900px",
      display: "flex",
      fontFamily: "sans-serif",
    });
    document.body.append(container);
    root = createRoot(container);
    const api = bridge();
    const manage = vi.fn();
    const content = (insets: { top: number; left: number; right: number; bottom: number }) => (
      <SafeAreaInsetsContext.Provider value={insets}>
        <ViewerHome bridge={api} onManage={manage} initialConnectionId="missing" />
      </SafeAreaInsetsContext.Provider>
    );
    await act(async () => root.render(content({ top, left, right, bottom })));
    const title = page.getByTestId("app-library-title");
    await expect.element(title).toBeVisible();
    await expect.element(page.getByTestId("shared-app-manual-open")).toBeVisible();
    const box = title.element().getBoundingClientRect();
    expect(box.top).toBeGreaterThanOrEqual(top);
    expect(box.left).toBeGreaterThanOrEqual(left);
    expect(box.right).toBeLessThanOrEqual(width - right);
    const options = page.getByTestId("app-library-options").element().getBoundingClientRect();
    expect(options.top).toBeGreaterThanOrEqual(top);
    expect(options.right).toBeLessThanOrEqual(width - right);
    const tile = page.getByTestId("shared-app-manual-open").element().getBoundingClientRect();
    expect(tile.left).toBeGreaterThanOrEqual(left);
    expect(tile.right).toBeLessThanOrEqual(width - right);
    expect(tile.width).toBeGreaterThanOrEqual(72);
    expect(api.open).not.toHaveBeenCalled();
    expect(api.hostState).not.toHaveBeenCalled();
    expect(page.getByTestId("app-library-back-to-projects").query()).toBeNull();
    await page.getByTestId("shared-app-manual-menu").click();
    await page.getByTestId("shared-app-manual-menu-forget").click();
    expect(api.forgetConnection).not.toHaveBeenCalled();
    await act(async () => root.render(content({ top: top + 12, left, right, bottom })));
    expect(title.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(top + 12);
    expect(api.connections).toHaveBeenCalledOnce();
    await page.screenshot({ path: `${OUT}/viewer-safe-area-${width}-${mode}-${scale}.png` });
  },
);
