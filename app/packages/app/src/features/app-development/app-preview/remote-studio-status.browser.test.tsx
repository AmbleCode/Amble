import React, { act, useCallback } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { darkTheme, lightTheme } from "@/styles/theme";
import { useBrowserStore } from "@/desktop/browser/store";
import { RemoteStudioSession, type RemoteStudioBridge } from "./remote-studio";
import { RemoteStudioStatus } from "./remote-studio-status";
import { UnifiedPreviewFrame } from "./unified-preview";

const OUTPUT = ".vitest-screenshots/preview-status";
const fixture = vi.hoisted(() => ({ mode: "dark" as "dark" | "light", platform: "web" }));
vi.mock("react-native", async (original) => {
  const native = await original<typeof import("react-native")>();
  return {
    ...native,
    Platform: {
      ...native.Platform,
      get OS() {
        return fixture.platform;
      },
    },
  };
});
const target = { serverId: "host", workspaceId: "project", scriptName: "preview" };
const ignoreModeChange = () => undefined;
const renderNative = () => null;

test("iOS preview denial keeps recovery and diagnostics without upgrade copy in Details", async () => {
  fixture.platform = "ios";
  // The iOS build ships with in-app subscriptions off; that flag is what removes the upgrade copy.
  process.env.EXPO_PUBLIC_IOS_SUBSCRIPTIONS_DISABLED = "true";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <RemoteStudioStatus
          loading={false}
          code="PREVIEW_PAID_REQUIRED"
          message="Upgrade to Amble Pro on your desktop."
          onRetry={ignoreModeChange}
        />,
      ),
    );
    expect(container.textContent).toContain("remaining allowance");
    await page.getByTestId("remote-studio-details").click();
    expect(container.textContent).toContain("PREVIEW_PAID_REQUIRED");
    expect(container.textContent).not.toMatch(/upgrade|Pro|desktop/i);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    fixture.platform = "web";
    vi.unstubAllGlobals();
    delete process.env.EXPO_PUBLIC_IOS_SUBSCRIPTIONS_DISABLED;
  }
});

function createCaptureBridge(code: string) {
  return {
    open: vi.fn(async () => {
      if (code === "loading")
        return new Promise<{ viewerId: string; url: string; partition: string }>(() => {});
      if (code !== "PREVIEW_APP_STOPPED") throw new Error(code);
      return { viewerId: "fixture", url: "about:blank", partition: "private" };
    }),
    state: vi.fn(async () => ({ state: "stopped", code })),
    close: vi.fn(async () => undefined),
  };
}

function PreviewPane({ browserId, bridge }: { browserId: string; bridge: RemoteStudioBridge }) {
  const renderScript = useCallback(
    () => (
      <RemoteStudioSession target={target} browserId={browserId} bridge={bridge}>
        <div>App content</div>
      </RemoteStudioSession>
    ),
    [browserId, bridge],
  );
  return (
    <UnifiedPreviewFrame
      layout="script"
      onLayoutChange={ignoreModeChange}
      renderScript={renderScript}
      renderNative={renderNative}
    />
  );
}

vi.mock("@/runtime/host-runtime", () => ({ useHostRuntimeIsConnected: () => true }));
vi.mock("@/hosts/add-host", () => ({ useAddHost: () => () => undefined }));
vi.mock("./account-pairing", () => ({ useAccountPairing: () => null }));

// Render the shipped glyphs and theme; only the host bridge is a fixture.
vi.mock("lucide-react-native", async (original) => {
  const stub = await original<Record<string, unknown>>();
  const names = {
    AppWindow: "app-window",
    ChevronDown: "chevron-down",
    ChevronRight: "chevron-right",
    Clock: "clock",
    Lock: "lock",
    Play: "play",
    RefreshCw: "refresh-cw",
    TriangleAlert: "triangle-alert",
    WifiOff: "wifi-off",
    MonitorPlay: "monitor-play",
    Smartphone: "smartphone",
  };
  const icons = await Promise.all(
    Object.entries(names).map(async ([name, file]) => {
      const icon = await vi.importActual<{ default: React.ElementType }>(
        `lucide-react-native/icons/${file}`,
      );
      return [name, icon.default];
    }),
  );
  return { ...stub, ...Object.fromEntries(icons) };
});
vi.mock("react-native-svg", async () => {
  const { createElement } = await import("react");
  const host =
    (tag: string) =>
    ({ children, ...props }: React.PropsWithChildren<object>) =>
      createElement(tag, props, children);
  return {
    default: host("svg"),
    Svg: host("svg"),
    Path: host("path"),
    Rect: host("rect"),
    Line: host("line"),
    Polyline: host("polyline"),
    Circle: host("circle"),
  };
});
vi.mock("react-native-unistyles", async () => {
  const themes = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? themes.darkTheme : themes.lightTheme);
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: current(), rt: { breakpoint: "md" } }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      create: (styles: Styles | ((theme: ReturnType<typeof current>) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: unknown) => object) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});

const captures = [
  {
    name: "stopped-desktop-dark",
    mode: "dark",
    width: 1000,
    height: 640,
    code: "PREVIEW_APP_STOPPED",
    title: "App stopped",
    action: "Start app",
  },
  {
    name: "stopped-compact-light",
    mode: "light",
    width: 320,
    height: 568,
    code: "PREVIEW_APP_STOPPED",
    title: "App stopped",
    action: "Start app",
  },
  {
    name: "disconnected-desktop-light",
    mode: "light",
    width: 1000,
    height: 640,
    code: "PREVIEW_DISCONNECTED",
    title: "Connection lost",
    action: "Reconnect",
  },
  {
    name: "disconnected-compact-dark",
    mode: "dark",
    width: 390,
    height: 568,
    code: "PREVIEW_DISCONNECTED",
    title: "Connection lost",
    action: "Reconnect",
  },
  {
    name: "denied-compact-light",
    mode: "light",
    width: 320,
    height: 568,
    code: "PREVIEW_ACCESS_DENIED",
    title: "Access denied",
    action: "Try again",
  },
  {
    name: "opening-compact-dark",
    mode: "dark",
    width: 390,
    height: 568,
    code: "loading",
    title: "Opening app…",
    action: null,
  },
] as const;

test.each(captures)("the real preview pane renders $name", async (capture) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.mode = capture.mode;
  await page.viewport(capture.width, capture.height);
  const theme = capture.mode === "dark" ? darkTheme : lightTheme;
  document.body.style.background = theme.colors.surface0;
  document.body.style.margin = "0";
  const container = document.createElement("div");
  container.style.cssText = `display:flex;flex-direction:column;width:${capture.width}px;height:${capture.height}px`;
  document.body.append(container);
  const root = createRoot(container);
  const browserId = useBrowserStore.getState().createBrowser({ initialUrl: "about:blank" });
  const bridge = createCaptureBridge(capture.code);
  try {
    await act(async () => root.render(<PreviewPane browserId={browserId} bridge={bridge} />));
    await expect.element(page.getByRole("heading", { name: capture.title })).toBeVisible();
    expect(container.textContent).not.toContain("PREVIEW_");
    const status = container.querySelector<HTMLElement>('[data-testid="remote-studio-status"]')!;
    const icon = status.querySelector("svg")!;
    expect(icon.querySelectorAll("path, rect, line, polyline, circle").length).toBeGreaterThan(0);
    if (capture.action) {
      await expect
        .element(page.getByRole("button", { name: capture.action, exact: true }))
        .toBeVisible();
      const action = status.querySelector<HTMLElement>('[data-testid="remote-studio-retry"]')!;
      const bounds = action.getBoundingClientRect();
      // Touch target in the compact layout; the pointer `md` control height (32) from md up.
      expect(bounds.height).toBeGreaterThanOrEqual(capture.width < 600 ? 44 : 32);
      expect(bounds.width).toBeLessThan(capture.width * 0.7);
    }
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(capture.width);
    const details = status.querySelector<HTMLElement>('[data-testid="remote-studio-details"]');
    if (details)
      expect(details.getBoundingClientRect().height).toBeGreaterThanOrEqual(
        capture.width < 600 ? 44 : 32,
      );
    expect(status.getBoundingClientRect().bottom).toBeLessThanOrEqual(capture.height + 1);
    await page.screenshot({ path: `${OUTPUT}/${capture.name}.png` });
  } finally {
    await act(async () => root.unmount());
    container.remove();
    document.body.style.background = "";
    document.body.style.margin = "";
    vi.unstubAllGlobals();
  }
});

test("diagnostics disclose from the keyboard and long guidance scrolls in a short pane", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.mode = "light";
  await page.viewport(320, 300);
  document.body.style.margin = "0";
  const container = document.createElement("div");
  container.style.cssText = "display:flex;width:320px;height:300px";
  document.body.append(container);
  const root = createRoot(container);
  const retry = vi.fn();
  const guidance = "Check that the computer running this app is online, then try again. ".repeat(6);
  try {
    await act(async () =>
      root.render(
        <RemoteStudioStatus
          loading={false}
          code="PREVIEW_TEST_FAILURE"
          message={guidance}
          onRetry={retry}
        />,
      ),
    );
    const details = container.querySelector<HTMLElement>('[data-testid="remote-studio-details"]')!;
    expect(details.getAttribute("aria-expanded")).toBe("false");
    expect(container.textContent).not.toContain("PREVIEW_TEST_FAILURE");
    details.focus();
    await userEvent.keyboard("{Enter}");
    expect(details.getAttribute("aria-expanded")).toBe("true");
    expect(container.textContent).toContain("PREVIEW_TEST_FAILURE");
    await page.getByTestId("remote-studio-retry").click();
    expect(retry).toHaveBeenCalledTimes(1);
    const scroll = container.querySelector<HTMLElement>('[data-testid="remote-studio-status"]')!
      .firstElementChild as HTMLElement;
    expect(scroll.scrollHeight).toBeGreaterThan(scroll.clientHeight);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
    await page.screenshot({ path: `${OUTPUT}/long-guidance-details.png` });
  } finally {
    await act(async () => root.unmount());
    container.remove();
    document.body.style.margin = "";
    vi.unstubAllGlobals();
  }
});
