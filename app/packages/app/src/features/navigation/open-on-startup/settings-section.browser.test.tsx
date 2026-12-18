/* eslint-disable react-perf/jsx-no-new-function-as-prop -- Fixture render ports compose retained Overview rows. */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { page } from "vitest/browser";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { HostOptionsCard } from "@/screens/settings/host-options-card";

vi.mock("expo-router", () => {
  const router = { push: vi.fn(), replace: vi.fn() };
  return { router, useRouter: () => router };
});
import { i18n } from "@/i18n/i18next";

void i18n;
const fixture = vi.hoisted(() => ({
  electron: true,
  mode: "dark",
  scale: 1,
  state: { available: true, enabled: false, status: "disabled" } as Record<string, unknown>,
  invoke: vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>(),
}));
vi.mock("@/constants/platform", async (original) => ({
  ...(await original<typeof import("@/constants/platform")>()),
  getIsElectron: () => fixture.electron,
}));
vi.mock("@/desktop/electron/invoke", () => ({ invokeDesktopCommand: fixture.invoke }));
vi.mock("@/hooks/use-is-local-daemon", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useIsLocalDaemon: (serverId: string) => serverId === "local",
}));
vi.mock("@react-navigation/native", () => ({ useIsFocused: () => true }));
vi.mock("@/features/host-presence/locked-host", () => ({
  LockedHostSettingsSection: ({ renderRows }: { renderRows: (rows: null) => React.ReactNode }) =>
    renderRows(null),
}));
vi.mock("@/features/browser-access/web-access", () => ({
  WebAccessSettingsSection: ({ renderRows }: { renderRows: (rows: null) => React.ReactNode }) =>
    renderRows(null),
}));
vi.mock("@/features/providers/provider-updates", () => ({
  ProviderUpdatesSettingsSection: ({
    renderRows,
  }: {
    renderRows: (rows: null) => React.ReactNode;
  }) => renderRows(null),
}));
vi.mock("@/features/host-presence/host-wake", () => ({
  HostWakeSettingsSection: ({ renderRows }: { renderRows: (rows: null) => React.ReactNode }) =>
    renderRows(null),
}));
vi.mock("@getpaseo/highlight", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  darkHighlightColors: {},
  lightHighlightColors: {},
}));

vi.mock("react-native-unistyles", async () => {
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => {
    const theme = fixture.mode === "dark" ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, value]) => [key, value * fixture.scale]),
      ) as typeof theme.fontSize,
    };
  };
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: window.innerWidth < 500 ? "xs" : "md" },
    }),
    StyleSheet: {
      ...NativeStyleSheet,
      create: (styles: Styles | ((theme: ReturnType<typeof current>) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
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

let root: Root;
let container: HTMLDivElement;
let client: QueryClient;
const toggle = () => page.getByRole("switch", { name: "Open Amble on startup" });
async function render(serverId = "local") {
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <HostOptionsCard serverId={serverId} />
      </QueryClientProvider>,
    ),
  );
}
beforeEach(async () => {
  fixture.electron = true;
  fixture.mode = "dark";
  fixture.scale = 1;
  fixture.state = { available: true, enabled: false, status: "disabled" };
  fixture.invoke.mockReset().mockImplementation(async (command, args) => {
    if (command === "set_open_on_startup") {
      fixture.state = {
        available: true,
        enabled: args?.enabled,
        status: args?.enabled ? "enabled" : "disabled",
      };
    }
    return fixture.state;
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  container = document.createElement("div");
  container.style.cssText = "max-width:720px;margin:16px auto;padding:16px";
  document.body.style.margin = "0";
  document.body.append(container);
  root = createRoot(container);
  await page.viewport(1100, 780);
});
afterEach(() => {
  act(() => root.unmount());
  client.clear();
  focusManager.setFocused(undefined);
  container.remove();
});

test.each([
  [1100, "dark", 1],
  [320, "light", 1.25],
] as const)(
  "shows the enabled native state on opening Overview at %ipx in %s",
  async (width, mode, scale) => {
    fixture.mode = mode;
    fixture.scale = scale;
    fixture.state = { available: true, enabled: true, status: "enabled" };
    await page.viewport(width, 780);
    await render();
    await expect.element(toggle()).toBeChecked();
    await expect.element(toggle()).toBeEnabled();
    await expect.element(page.getByTestId("host-permissions-open")).not.toBeInTheDocument();
    expect(container.textContent).not.toContain("Enable Amble in Windows Settings");
    expect(fixture.invoke.mock.calls.every(([command]) => command === "get_open_on_startup")).toBe(
      true,
    );
    const { darkTheme, lightTheme } = await import("@/styles/theme");
    container.style.backgroundColor = (mode === "dark" ? darkTheme : lightTheme).colors.surface0;
    const row = container.querySelector('[data-testid="open-on-startup-setting"]')!;
    const bounds = row.getBoundingClientRect();
    expect(bounds.right).toBeLessThanOrEqual(width);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../../../../output/open-on-startup-20261007/state-fix-initial-${width}-${mode}.png`,
    });
  },
);

test("refreshes Windows startup approval when the app returns to the foreground", async () => {
  fixture.state = { available: true, enabled: false, status: "blocked" };
  await render();
  await expect.element(toggle()).toBeEnabled();
  await expect.element(toggle()).not.toBeChecked();
  await act(async () => focusManager.setFocused(false));
  fixture.state = { available: true, enabled: true, status: "enabled" };
  await act(async () => focusManager.setFocused(true));
  await expect.element(toggle()).toBeChecked();
  expect(container.textContent).not.toContain("Enable Amble in Windows Settings");
  expect(fixture.invoke.mock.calls.every(([command]) => command === "get_open_on_startup")).toBe(
    true,
  );
});

test.each([
  [1100, "dark", 1],
  [320, "light", 1.25],
] as const)(
  "Overview startup switch saves both values at %ipx in %s",
  async (width, mode, scale) => {
    fixture.mode = mode;
    fixture.scale = scale;
    await page.viewport(width, 780);
    await render();
    await expect.element(toggle()).toBeEnabled();
    await expect.element(toggle()).not.toBeChecked();
    expect(fixture.invoke).not.toHaveBeenCalledWith("set_open_on_startup", expect.anything());
    await toggle().click();
    await expect.element(toggle()).toBeChecked();
    await expect.element(toggle()).toBeEnabled();
    expect(fixture.invoke).toHaveBeenCalledWith("set_open_on_startup", { enabled: true });
    const { darkTheme, lightTheme } = await import("@/styles/theme");
    const theme = mode === "dark" ? darkTheme : lightTheme;
    container.style.backgroundColor = theme.colors.surface0;
    const expected = document.createElement("span");
    expected.style.color = theme.colors.accent;
    await expect
      .poll(
        () => getComputedStyle(container.querySelector('[role="switch"] > div')!).backgroundColor,
      )
      .toBe(expected.style.color);
    const row = container.querySelector('[data-testid="open-on-startup-setting"]')!;
    const bounds = row.getBoundingClientRect();
    const control = container.querySelector('[role="switch"]')!.getBoundingClientRect();
    expect(bounds.right).toBeLessThanOrEqual(width);
    expect(control.right).toBeLessThanOrEqual(bounds.right);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../../../../output/open-on-startup-20261007/overview-${width}-${mode}.png`,
    });
    await toggle().click();
    await expect.element(toggle()).not.toBeChecked();
    expect(fixture.invoke).toHaveBeenCalledWith("set_open_on_startup", { enabled: false });
  },
);

test("retains native state on failure and permits recovery without exposing details", async () => {
  await render();
  await expect.element(toggle()).toBeEnabled();
  fixture.invoke.mockRejectedValueOnce(new Error("private native path"));
  await toggle().click();
  await expect.element(page.getByRole("alert")).toHaveTextContent("DESKTOP_STARTUP_SAVE_FAILED");
  await expect.element(toggle()).not.toBeChecked();
  await expect.element(toggle()).toBeEnabled();
  expect(container.textContent).not.toContain("private native path");
  await toggle().click();
  await expect.element(toggle()).toBeChecked();
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
});

test("load failure offers a read-only retry", async () => {
  fixture.invoke.mockRejectedValueOnce(new Error("private path"));
  await render();
  await expect.element(page.getByRole("alert")).toHaveTextContent("DESKTOP_STARTUP_READ_FAILED");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect.element(toggle()).toBeEnabled();
  expect(fixture.invoke.mock.calls.every(([command]) => command === "get_open_on_startup")).toBe(
    true,
  );
});

test.each([
  ["requires-approval", "macOS System Settings"],
  ["blocked", "Windows Settings"],
])("shows %s as requiring OS action", async (status, guidance) => {
  fixture.state = { available: true, enabled: false, status };
  await render();
  await expect.element(toggle()).toBeEnabled();
  await expect.element(toggle()).not.toBeChecked();
  expect(container.textContent).toContain(guidance);
});

test.each(["remote", "browser", "unsupported", "development"])(
  "gates %s startup controls",
  async (kind) => {
    if (kind === "browser") fixture.electron = false;
    if (kind === "unsupported")
      fixture.state = { available: false, reason: "unsupported-platform" };
    if (kind === "development") fixture.state = { available: false, reason: "development" };
    await render(kind === "remote" ? "remote" : "local");
    if (kind === "development") {
      await expect.element(toggle()).toBeDisabled();
      await expect.element(page.getByText("Available in the installed desktop app")).toBeVisible();
    } else {
      await expect.element(toggle()).not.toBeInTheDocument();
      await expect.element(page.getByTestId("host-lifecycle-settings")).not.toBeInTheDocument();
      if (kind !== "unsupported") expect(fixture.invoke).not.toHaveBeenCalled();
    }
  },
);

test("suppresses duplicate pending saves and ignores late errors on another host", async () => {
  await render();
  await expect.element(toggle()).toBeEnabled();
  let reject!: (error: Error) => void;
  fixture.invoke.mockImplementationOnce(
    () =>
      new Promise((_, no) => {
        reject = no;
      }),
  );
  await toggle().click();
  await expect.element(toggle()).toBeDisabled();
  await toggle().click({ force: true });
  expect(fixture.invoke.mock.calls.filter(([name]) => name === "set_open_on_startup")).toHaveLength(
    1,
  );
  await render("remote");
  await act(async () => reject(new Error("late failure")));
  await expect.element(toggle()).not.toBeInTheDocument();
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
});

test("returning to Overview refreshes a startup change made in the OS", async () => {
  await render();
  await expect.element(toggle()).toBeEnabled();
  await render("remote");
  fixture.state = { available: true, enabled: true, status: "enabled" };
  await render();
  await expect.element(toggle()).toBeChecked();
  expect(fixture.invoke.mock.calls.filter(([name]) => name === "set_open_on_startup")).toHaveLength(
    0,
  );
});
