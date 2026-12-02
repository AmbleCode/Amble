import { createElement, type ComponentType, type ElementType } from "react";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { Theme } from "@/styles/theme";
import { i18n } from "@/i18n/i18next";
import { MobileHostPickerSheet } from "./mobile-host-card";
import { useMobileHostPickerStore } from "./mobile-host-picker-store";

const fixture = vi.hoisted(() => ({
  mode: "dark",
  scale: 1,
  selected: ["mac", "pc"],
  hosts: [
    { serverId: "mac", label: "MacBook Air", connections: [], preferredConnectionId: null },
    {
      serverId: "pc",
      label: "Play Reviewer Computer with a longer name",
      connections: [],
      preferredConnectionId: null,
    },
  ],
  routes: {} as Record<string, { type: "relay" | "directTcp"; endpoint: string; display: string }>,
  toggle: vi.fn(),
  refresh: vi.fn(),
  discover: vi.fn(async () => []),
}));

vi.mock("@/constants/platform", () => ({
  isWeb: true,
  isNative: false,
  getIsElectron: () => true,
  getIsElectronMac: () => false,
}));
vi.mock("@/features/pairing/pair-device", () => ({ discoverNearbyHosts: fixture.discover }));
vi.mock("./preview-teardown", () => ({ closePreviewsForDeselectedHosts: vi.fn() }));
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => fixture.hosts,
  useHostRuntimeSnapshot: (serverId: string) => ({
    connectionStatus: "online",
    activeConnection: fixture.routes[serverId],
  }),
  getHostRuntimeStore: () => ({
    refreshConnection: fixture.refresh,
    getSnapshot: () => ({ connectionStatus: "online" }),
  }),
}));
vi.mock("@/stores/mobile-host-selection-store", () => ({
  useMobileHostSelection: Object.assign(
    (select: (state: { serverIds: string[]; toggle: typeof fixture.toggle }) => unknown) =>
      select({ serverIds: fixture.selected, toggle: fixture.toggle }),
    { getState: () => ({ serverIds: fixture.selected }) },
  ),
}));
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const theme = () => {
    const base = fixture.mode === "dark" ? darkTheme : lightTheme;
    return {
      ...base,
      fontSize: Object.fromEntries(
        Object.entries(base.fontSize).map(([key, size]) => [key, size * fixture.scale]),
      ) as Theme["fontSize"],
    };
  };
  const runtime = () => ({
    breakpoint: window.innerWidth < 500 ? "xs" : "md",
    screen: { width: window.innerWidth, height: window.innerHeight },
    insets: { top: 0, bottom: 0, left: 0, right: 0 },
  });
  return {
    StyleSheet: {
      create: (
        styles:
          | Record<string, unknown>
          | ((theme: Theme, runtime: unknown) => Record<string, unknown>),
      ) =>
        typeof styles === "function"
          ? new Proxy({}, { get: (_target, key: string) => styles(theme(), runtime())[key] })
          : styles,
      absoluteFillObject: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0 },
    },
    useUnistyles: () => ({ theme: theme(), rt: runtime() }),
    withUnistyles: (
      Component: ComponentType<Record<string, unknown>>,
      mapping?: (theme: Theme) => object,
    ) =>
      function Themed({ uniProps, ...props }: Record<string, unknown>) {
        return createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...(typeof uniProps === "function" ? uniProps(theme()) : {}),
        });
      },
  };
});
// Render the shipped glyph paths through DOM SVG; native bottom-sheet acceptance
// remains separate. The real sheet header, body, controls and palettes are used.
vi.mock("lucide-react-native", async () => {
  const original = await vi.importActual("lucide-react-native");
  const names = {
    Check: "check",
    ChevronDown: "chevron-down",
    Monitor: "monitor",
    Plus: "plus",
    RefreshCw: "refresh-cw",
    Settings: "settings",
    X: "x",
    ArrowLeft: "arrow-left",
    Search: "search",
  };
  const icons = await Promise.all(
    Object.entries(names).map(async ([name, path]) => {
      const icon = await vi.importActual<{ default: ElementType }>(
        `lucide-react-native/icons/${path}`,
      );
      return [name, icon.default];
    }),
  );
  return { ...original, ...Object.fromEntries(icons) };
});
vi.mock("react-native-svg", () => ({
  default: (props: Record<string, unknown>) => createElement("svg", props),
  Svg: (props: Record<string, unknown>) => createElement("svg", props),
  Path: (props: Record<string, unknown>) => createElement("path", props),
  Rect: (props: Record<string, unknown>) => createElement("rect", props),
  Line: (props: Record<string, unknown>) => createElement("line", props),
  Polyline: (props: Record<string, unknown>) => createElement("polyline", props),
  Circle: (props: Record<string, unknown>) => createElement("circle", props),
}));

beforeEach(async () => {
  await i18n.changeLanguage("en");
  fixture.discover.mockReset().mockResolvedValue([]);
  fixture.refresh.mockReset().mockImplementation(async (serverId: string) => {
    if (serverId === "mac")
      fixture.routes.mac = {
        type: "directTcp",
        endpoint: "192.168.1.5:6792",
        display: "192.168.1.5:6792",
      };
  });
  fixture.routes = Object.fromEntries(
    fixture.hosts.map(({ serverId }) => [
      serverId,
      { type: "relay", endpoint: "relay.example.test:443", display: "relay" },
    ]),
  );
  fixture.toggle.mockClear();
  useMobileHostPickerStore.setState({ open: true });
  document.body.style.margin = "0";
});
afterEach(() => {
  cleanup();
  useMobileHostPickerStore.setState({ open: false });
});

const noop = () => {};

test.each([
  [320, "light", 1.3],
  [390, "dark", 1],
  [1024, "dark", 1],
] as const)("refresh and truthful route status fit %ipx in %s", async (width, mode, scale) => {
  await page.viewport(width, 850);
  fixture.mode = mode;
  fixture.scale = scale;
  const view = render(<MobileHostPickerSheet onAddHost={noop} onOpenHostSettings={noop} />);
  await waitFor(() => expect(view.getAllByText("Remote · Connected")).toHaveLength(2));
  const refresh = view.getByRole("button", { name: "Refresh computers" });
  expect(refresh.querySelector("svg")).toBeTruthy();
  const sheet = view.getByTestId("mobile-host-picker").getBoundingClientRect();
  const rect = refresh.getBoundingClientRect();
  // Touch widths keep a 44pt target; the shared md control is 32 on a pointer desktop.
  expect(rect.width).toBeGreaterThanOrEqual(width < 600 ? 44 : 32);
  expect(rect.height).toBeGreaterThanOrEqual(width < 600 ? 44 : 32);
  expect(rect.right).toBeLessThanOrEqual(sheet.right);
  expect(rect.top).toBeLessThan(
    view.getByTestId("mobile-host-option-mac").getBoundingClientRect().top,
  );
  await page.getByRole("button", { name: "Refresh computers" }).click();
  await waitFor(() => expect(view.getByText("Local · Connected")).toBeTruthy());
  expect(view.getByText("Remote · Connected")).toBeTruthy();
  for (const serverId of ["mac", "pc"]) {
    const status = view.getByTestId(`mobile-host-option-status-${serverId}`);
    expect(status.scrollWidth).toBeLessThanOrEqual(status.clientWidth);
  }
  expect(fixture.toggle).not.toHaveBeenCalled();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  await page.screenshot({
    path: `../../../../../../../output/computer-refresh-${width}-${mode}-20261002.png`,
  });
});
