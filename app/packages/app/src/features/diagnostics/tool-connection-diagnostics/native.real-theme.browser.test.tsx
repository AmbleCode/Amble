import React, { act, createElement, type ElementType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { darkTheme, lightTheme } from "@/styles/theme";
import type { NativeMcpReport } from "@getpaseo/protocol/tool-connection-diagnostics";
import { NativeConnectionPanel } from "./native-panel";
import type { ToolDiagnosticsClient } from "./model";
import { PanelVisibilityProvider } from "@/components/settings/panel-visibility";

const surface = vi.hoisted(() => ({ theme: "light", width: 1280 }));

// Use the real Review result modal fixture's theme adapter. Only the native
// Unistyles registry is replaced; the shipped theme, panel and buttons render.
vi.mock("react-native-unistyles", async () => {
  const themes = await import("@/styles/theme");
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const current = () => (surface.theme === "dark" ? themes.darkTheme : themes.lightTheme);
  return {
    StyleSheet: {
      ...NativeStyleSheet,
      create: (
        styles:
          | Record<string, unknown>
          | ((theme: ReturnType<typeof current>) => Record<string, unknown>),
      ) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              (typeof styles === "function" ? styles(current()) : styles)[key],
          },
        ),
    },
    withUnistyles: (
      Component: ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: surface.width < 768 ? "xs" : "lg" },
    }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
  };
});

let root: Root | undefined;
let container: HTMLDivElement | undefined;
beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  vi.unstubAllGlobals();
});
function mount(client: ToolDiagnosticsClient) {
  const theme = surface.theme === "dark" ? darkTheme : lightTheme;
  Object.assign(document.body.style, {
    margin: "0",
    background: theme.colors.surface0,
    fontFamily: theme.fontFamily.ui,
  });
  container = document.createElement("div");
  Object.assign(container.style, {
    boxSizing: "border-box",
    width: "100%",
    maxWidth: "660px",
    margin: "0 auto",
    padding: "16px",
    background: theme.colors.surface1,
  });
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(view(client)));
}
function view(client: ToolDiagnosticsClient, visible = true) {
  return (
    <PanelVisibilityProvider visible={visible}>
      <NativeConnectionPanel
        client={client}
        agentId="selected-conversation"
        serverName="project-tools"
      />
    </PanelVisibilityProvider>
  );
}
const report: NativeMcpReport = {
  agentId: "selected-conversation",
  serverName: "project-tools",
  provider: "claude:work-account",
  observedAt: "2026-10-24T08:00:00.000Z",
  provenance: "native-conversation-mcp",
  status: "failed",
  authentication: "unknown",
  reconnect: true,
  token: "native-identity-claim",
};
test.each([
  { width: 1280, theme: "light" },
  { width: 390, theme: "dark" },
])("native MCP explicit recovery with shipped $theme theme at $width", async ({ width, theme }) => {
  surface.width = width;
  surface.theme = theme;
  await page.viewport(width, 844);
  const observed = {
    ...report,
    provider: width === 390 ? "claude:work-account-infrastructure-integration" : report.provider,
  };
  const nativeToolConnection = vi.fn(
    async (...args: Parameters<NonNullable<ToolDiagnosticsClient["nativeToolConnection"]>>) =>
      args[2] === "status"
        ? observed
        : { ...observed, status: "connected" as const, reconnect: false, token: undefined },
  );
  mount({
    supportsNativeMcpHealth: () => true,
    nativeToolConnection,
  } as unknown as ToolDiagnosticsClient);
  expect(nativeToolConnection).not.toHaveBeenCalled();
  await page.getByRole("button", { name: "Check conversation connection" }).click();
  await expect
    .element(page.getByText(`Connection failed \u00b7 ${observed.provider}`))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Reconnect selected server" }))
    .toBeVisible();
  expect(container!.textContent).not.toMatch(/https:|secret/);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  const bounds = container!.getBoundingClientRect();
  for (const button of container!.querySelectorAll("button")) {
    const rect = button.getBoundingClientRect();
    expect(rect.left).toBeGreaterThanOrEqual(bounds.left);
    expect(rect.right).toBeLessThanOrEqual(bounds.right);
    // Touch layouts keep a 44 target; the shared md control is 32 on a pointer desktop.
    expect(rect.height).toBeGreaterThanOrEqual(width < 700 ? 44 : 32);
  }
  await document.fonts.ready;
  await page.screenshot({
    path: `../../../../../../../output/kilo-next-20261024/native/native-mcp-${theme}-${width}.png`,
  });
  await page.getByRole("button", { name: "Reconnect selected server" }).click();
  await expect.element(page.getByText(`Connected \u00b7 ${observed.provider}`)).toBeVisible();
  expect(nativeToolConnection.mock.calls[1].slice(0, 4)).toEqual([
    "project-tools",
    "selected-conversation",
    "reconnect",
    report.token,
  ]);
  expect(nativeToolConnection).toHaveBeenCalledTimes(2);
});
test("old host has an honest update state and no native request", async () => {
  const nativeToolConnection = vi.fn();
  mount({ nativeToolConnection } as unknown as ToolDiagnosticsClient);
  await expect
    .element(
      page.getByText(
        "Update this computer to inspect native conversation connections. Saved HTTP tests remain available.",
      ),
    )
    .toBeVisible();
  expect(nativeToolConnection).not.toHaveBeenCalled();
});
test("client replacement and retained hiding retire pending observations and recovery tokens", async () => {
  let finish!: (value: NativeMcpReport) => void;
  let signal: AbortSignal | undefined;
  const pending = vi.fn(
    (...args: Parameters<NonNullable<ToolDiagnosticsClient["nativeToolConnection"]>>) => {
      signal = args[4];
      return new Promise<NativeMcpReport>((resolve) => {
        finish = resolve;
      });
    },
  );
  mount({
    supportsNativeMcpHealth: () => true,
    nativeToolConnection: pending,
  } as unknown as ToolDiagnosticsClient);
  await page.getByRole("button", { name: "Check conversation connection" }).click();
  const replacement = vi.fn(async () => ({ ...report, provider: "claude:replacement-account" }));
  const client = {
    supportsNativeMcpHealth: () => true,
    nativeToolConnection: replacement,
  } as unknown as ToolDiagnosticsClient;
  act(() => root!.render(view(client)));
  expect(signal?.aborted).toBe(true);
  finish(report);
  await Promise.resolve();
  expect(container!.textContent).not.toContain("claude:work-account");
  await page.getByRole("button", { name: "Check conversation connection" }).click();
  await expect
    .element(page.getByText("Connection failed · claude:replacement-account"))
    .toBeVisible();
  act(() => root!.render(view(client, false)));
  expect(container!.textContent).toBe("");
  expect(replacement).toHaveBeenCalledOnce();
  act(() => root!.render(view(client)));
  expect(container!.textContent).not.toContain("claude:replacement-account");
  expect(replacement).toHaveBeenCalledOnce();
});
