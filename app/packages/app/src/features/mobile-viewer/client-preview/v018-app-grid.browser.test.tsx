import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { View } from "react-native";
import { page } from "vitest/browser";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { AppLibrary } from "./app-library";
import { useAppLibraryPins, useAppLibraryRecents } from "./app-library-pins";
import {
  ViewerErrorHistorySection,
  useErrorHistoryStore,
} from "@/features/diagnostics/error-history";

const fixture = vi.hoisted(() => ({ mode: "dark", scale: 1 }));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isCompactBreakpoint: (breakpoint?: string) => breakpoint === "xs" || breakpoint === "sm",
  useIsCompactFormFactor: () => window.innerWidth < 720,
}));
// Browser compact evidence uses the real adaptive desktop dialog; native sheets require device acceptance.
vi.mock("@/desktop/host", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desktop/host")>()),
  isElectronRuntime: () => true,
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

const LONG_NAME = "Temporary Concierge viewer review";
const saved = [
  LONG_NAME,
  "Daybook",
  "Field Notes — coastal survey team workspace",
  "Stockroom",
  "Tide Tables",
].map((label, index) => ({ connectionId: `grid-${index}`, label }));
let root: Root;
let container: HTMLDivElement;
const OUT = "../../../../../../../output/v018-fixes-20261012/library";
const surfaceStyle = { gap: 24 };

beforeEach(async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.mode = "dark";
  fixture.scale = 1;
  useAppLibraryPins.setState({ pinnedConnectionIds: [] });
  useAppLibraryRecents.setState({ lastOpenedAt: {} });
  useErrorHistoryStore.getState().clearAll();
  await i18n.changeLanguage("en");
});
afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  document.body.style.backgroundColor = "";
  vi.unstubAllGlobals();
});

async function mount(width: number, count: number, error: string | null = null) {
  await page.viewport(width, 900);
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  document.body.style.backgroundColor = (
    fixture.mode === "dark" ? darkTheme : lightTheme
  ).colors.surface0;
  container = document.createElement("div");
  Object.assign(container.style, {
    width: `${width}px`,
    boxSizing: "border-box",
    padding: "24px 16px",
    fontFamily: "sans-serif",
  });
  document.body.append(container);
  root = createRoot(container);
  const connections = saved.slice(0, count);
  await act(async () =>
    root.render(
      <View style={surfaceStyle}>
        <AppLibrary
          connections={connections}
          busy={false}
          error={error}
          onOpen={vi.fn()}
          onRefresh={vi.fn()}
          onManage={vi.fn()}
        />
        <ViewerErrorHistorySection connections={connections} maxWidth={960} />
      </View>,
    ),
  );
  await expect.poll(() => container.scrollWidth).toBeLessThanOrEqual(width);
}

test.each([
  [320, "light", 1.5, 1],
  [390, "dark", 1, 1],
  [390, "light", 1.5, 5],
  [844, "dark", 1, 5],
  [1280, "light", 1, 5],
] as const)(
  "tiles stay wholly visible at %ipx %s scale %s count %i",
  async (width, mode, scale, count) => {
    fixture.mode = mode;
    fixture.scale = scale;
    await mount(width, count);
    const first = page.getByTestId("shared-app-grid-0-open");
    for (let index = 0; index < count; index++) {
      const tile = page.getByTestId(`shared-app-grid-${index}-open`).element();
      const box = tile.getBoundingClientRect();
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(width);
      expect(box.width).toBeGreaterThanOrEqual(72);
      expect(box.height).toBeGreaterThanOrEqual(44);
      const menu = page
        .getByTestId(`shared-app-grid-${index}-menu`)
        .element()
        .getBoundingClientRect();
      expect(menu.left).toBeGreaterThanOrEqual(box.left);
      expect(menu.right).toBeLessThanOrEqual(box.right);
    }
    await first.click();
    await page.getByTestId("shared-app-grid-0-menu").click();
    await expect.element(page.getByTestId("shared-app-grid-0-menu-pin")).toBeVisible();
    await page.getByTestId("shared-app-grid-0-menu-about").click();
    await expect.element(page.getByText("App-only access", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await page.viewport(width < 720 ? 844 : 390, 900);
    container.style.width = `${width < 720 ? 844 : 390}px`;
    await act(async () =>
      root.render(
        <AppLibrary
          connections={saved.slice(0, count)}
          busy={false}
          error={null}
          onOpen={vi.fn()}
          onRefresh={vi.fn()}
        />,
      ),
    );
    await page.viewport(width, 900);
    container.style.width = `${width}px`;
    await act(async () =>
      root.render(
        <AppLibrary
          connections={saved.slice(0, count)}
          busy={false}
          error={null}
          onOpen={vi.fn()}
          onRefresh={vi.fn()}
        />,
      ),
    );
    await expect.poll(() => first.element().getBoundingClientRect().left).toBeGreaterThanOrEqual(0);
    await page.screenshot({ path: `${OUT}/app-grid-${width}-${mode}-${scale}-${count}.png` });
  },
);
