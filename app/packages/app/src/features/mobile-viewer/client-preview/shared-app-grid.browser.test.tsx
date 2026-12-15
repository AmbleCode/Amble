import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { View } from "react-native";
import { page } from "vitest/browser";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { AppLibrary } from "./app-library";
import { useAppLibraryPins, useAppLibraryRecents } from "./app-library-pins";
import { ViewerErrorHistorySection } from "@/features/diagnostics/error-history";
import { recordDeviceError, useErrorHistoryStore } from "@/features/diagnostics/error-history";
vi.mock("@/features/account-billing/account", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  AccountSection: () => <div>Account sign-in</div>,
}));

const fixture = vi.hoisted(() => ({ mode: "dark", scale: 1 }));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  isCompactBreakpoint: (breakpoint?: string) => breakpoint === "xs" || breakpoint === "sm",
  useIsCompactFormFactor: () => window.innerWidth < 720,
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  getHostRuntimeStore: () => ({ getHosts: () => [] }),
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
const OUT = "../../../../../../../output/shared-app-grid-20261007";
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
  [1280, "dark", 1, 1],
  [1280, "dark", 1, 5],
  [1280, "light", 1, 5],
  [390, "dark", 1, 5],
  [320, "light", 1.4, 5],
  [390, "light", 1, 0],
] as const)("app grid at %ipx, %s, scale %s, %i apps", async (width, mode, scale, count) => {
  fixture.mode = mode;
  fixture.scale = scale;
  await mount(width, count);
  expect(container.querySelector('[data-testid="app-library-spotlight"]')).toBeNull();
  const toggle = page.getByTestId("viewer-error-history-toggle");
  await expect.element(toggle).toHaveAttribute("aria-expanded", "false");
  await expect.element(page.getByTestId("viewer-error-history-details")).not.toBeVisible();
  if (count > 0) {
    await expect
      .element(page.getByRole("button", { name: `Open ${LONG_NAME}`, exact: true }))
      .toBeVisible();
    const app = page.getByTestId("shared-app-grid-0-open");
    const box = app.element().getBoundingClientRect();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(container.textContent).not.toContain("Open app");
    app.element().focus();
    await expect.element(page.getByTestId("shared-app-grid-0-menu")).toBeVisible();
  }
  await page.screenshot({ path: `${OUT}/grid-${width}-${mode}-${scale}-${count}.png` });
});

test("the issue disclosure preserves filters and reveals new authorized failures", async () => {
  await mount(390, 1);
  const toggle = page.getByTestId("viewer-error-history-toggle");
  await toggle.click();
  await page.getByTestId("error-history-filters-toggle").click();
  const filters = page.getByTestId("error-history-advanced-filters");
  await expect.element(filters).toBeVisible();
  await toggle.click();
  await expect.element(filters).not.toBeVisible();
  await toggle.click();
  await expect.element(filters).toBeVisible();
  await toggle.click();
  await act(async () =>
    recordDeviceError({
      code: "PREVIEW_CONNECTION_TIMEOUT",
      deviceId: "private-other-app",
      connectionId: "not-admitted",
    }),
  );
  await expect.element(toggle).toHaveAttribute("aria-expanded", "false");
  await expect
    .element(page.getByTestId("viewer-error-history-count"))
    .toHaveTextContent("All issues (0)");
  expect(container.textContent).not.toContain("private-other-app");
  await act(async () =>
    recordDeviceError({
      code: "PREVIEW_CONNECTION_TIMEOUT",
      deviceId: "this-device",
      connectionId: "grid-0",
    }),
  );
  await expect.element(toggle).toHaveAttribute("aria-expanded", "true");
  await expect
    .element(page.getByTestId("viewer-error-history-count"))
    .toHaveTextContent("Unresolved (1)");
  expect(page.getByTestId("error-history-clear").query()).toBeNull();
  await page.screenshot({ path: `${OUT}/issues-expanded-390.png` });
});

test("app connection failure remains readable and opening controls stay reachable", async () => {
  await mount(320, 1, "The shared app could not connect");
  await expect.element(page.getByTestId("app-library-error")).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: `Open ${LONG_NAME}`, exact: true }))
    .toBeVisible();
  await page.screenshot({ path: `${OUT}/connection-error-320.png` });
});
