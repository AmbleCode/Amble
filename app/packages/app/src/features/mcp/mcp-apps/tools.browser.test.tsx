import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, test, vi } from "vitest";
import { commands, page } from "vitest/browser";
import { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { ToolSetupSection } from "@/features/connections/service-connections/tool-setup";
import { PanelVisibilityProvider } from "@/components/settings/panel-visibility";
import type { Theme } from "@/styles/theme";

const fixture = vi.hoisted(() => ({
  client: null as unknown,
  manage: true,
  feature: true,
  connected: true,
  mode: "light" as "light" | "dark",
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => fixture.client,
  useHostRuntimeIsConnected: () => fixture.connected,
}));
vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: {
        host: {
          serverInfo: {
            hostname: "Fixture computer",
            permissions: fixture.manage ? ["daemon.manage"] : [],
            features: { mcpServers: true, mcpAppsReadOnly: fixture.feature },
          },
        },
      },
    }),
}));
vi.mock("@/hooks/use-providers-snapshot", () => ({
  useProvidersSnapshot: () => ({ entries: [] }),
}));
vi.mock("../mcp-servers/server-sheet", () => ({ McpServerSheet: () => null }));
vi.mock("../mcp-servers/paste-sheet", () => ({ McpPasteSheet: () => null }));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: async () => false }));
vi.mock("@getpaseo/highlight", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  darkHighlightColors: {},
  lightHighlightColors: {},
}));
vi.mock("react-i18next", async () => {
  const { enLocalized: en } = await import("@/features/navigation/i18n-overlay/locales/en");
  return {
    initReactI18next: { type: "3rdParty", init: () => undefined },
    useTranslation: () => ({
      t: (key: string, values: Record<string, string> = {}) => {
        let value: unknown = en;
        for (const segment of key.split(".")) value = (value as Record<string, unknown>)?.[segment];
        if (typeof value !== "string") return key;
        return value.replace(/\{\{(\w+)\}\}/g, (_, name: string) => values[name] ?? name);
      },
    }),
  };
});
vi.mock("react-native-unistyles", async () => {
  const { lightTheme, darkTheme } = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? darkTheme : lightTheme);
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      create: (styles: Styles | ((theme: Theme) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_, key: string) =>
              (typeof styles === "function" ? styles(current()) : styles)[key],
          },
        ),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});

test.each([
  [390, 844, "light"],
  [1280, 800, "dark"],
] as const)(
  "reachable Connections → real host → SDK → sandbox %s × %s %s; invalidation removes UI",
  async (width, height, mode) => {
    fixture.mode = mode;
    await page.viewport(width, height);
    const { lightTheme, darkTheme } = await import("@/styles/theme");
    document.body.style.background = (mode === "dark" ? darkTheme : lightTheme).colors.background;
    const url = await commands.startMcpAppsFixture();
    const client = new DaemonClient({ url, clientId: "fixture-browser" });
    fixture.client = client;
    const query = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRegistriesRoot(host);
    const render = async (visible = true) =>
      act(async () =>
        root.render(
          <QueryClientProvider client={query}>
            <PanelVisibilityProvider visible={visible}>
              <ToolSetupSection serverId="host" />
            </PanelVisibilityProvider>
          </QueryClientProvider>,
        ),
      );
    try {
      await client.connect();
      expect(client.getLastServerInfoMessage()?.features?.mcpAppsReadOnly).toBe(true);
      await render();
      const registryRow = page.getByTestId("tool-registry-row").getByRole("button");
      const registry = page.getByTestId("tool-registry-sheet");
      await registryRow.click();
      await expect.element(registry).toBeVisible();
      await registry.getByRole("button", { name: "Choose fixture tool UIs" }).click();
      await page.getByRole("button", { name: "Browse declared UIs" }).click();
      await page.getByRole("button", { name: "Open totals read-only UI" }).click();
      await expect
        .poll(() =>
          document.querySelector("iframe[title='totals read-only UI']")?.getAttribute("sandbox"),
        )
        .toBe("allow-scripts");
      expect(await commands.interactMcpApp()).toBe(1);
      const appearance = await commands.inspectMcpAppAppearance("totals read-only UI");
      expect(appearance.scheme).toBe(mode);
      if (mode === "dark") expect(appearance.color).not.toBe("rgb(0, 0, 0)");
      expect(host.textContent).toContain("Computer tool registry");
      await expect
        .element(registry.getByText(/Local command and SSE UIs are unsupported/))
        .toBeVisible();
      expect(host.querySelector('[data-testid="tool-setup"]')).not.toBeNull();
      await page.screenshot({
        path: `../../../../../../../output/docs-research-implementation-20261008/mcp-apps/production-tools-${width}-${mode}.png`,
      });
      await client.setMcpRegistry({
        servers: { fixture: { type: "http", url: "http://127.0.0.1:1/changed" } },
      });
      await expect
        .poll(() => document.querySelector("iframe[title='totals read-only UI']"))
        .toBeNull();
      await registry.getByRole("button", { name: "Close", exact: true }).click();
      await expect.element(registry).not.toBeVisible();
      await expect.element(registryRow).toHaveFocus();
      await render(false);
      expect(document.querySelector("iframe[title='totals read-only UI']")).toBeNull();
      fixture.manage = false;
      await render();
      expect(document.querySelector("iframe[title='totals read-only UI']")).toBeNull();
      fixture.manage = true;
      fixture.feature = false;
      await render();
      await registryRow.click();
      await expect.element(registry.getByText(/Update this computer/)).toBeVisible();
      expect(document.querySelector("iframe[title='totals read-only UI']")).toBeNull();
    } finally {
      await act(async () => root.unmount());
      host.remove();
      query.clear();
      await client.close().catch(() => undefined);
      await commands.stopMcpAppsFixture();
      fixture.manage = true;
      fixture.feature = true;
      fixture.connected = true;
    }
  },
  60_000,
);
