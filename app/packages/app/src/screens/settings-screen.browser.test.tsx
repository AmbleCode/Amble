import React, { act } from "react";
import { cleanup, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { darkTheme, lightTheme } from "@/styles/theme";
import type { SettingsView } from "@/navigation/settings-navigation";
import type { HostProfile } from "@/types/host-connection";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToastProvider } from "@/contexts/toast-context";
import { AppearanceProvider } from "@/appearance/provider";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useHostFeature } from "@/runtime/host-features";
import { renderWithRegistries } from "@/core-actions/testing";
import SettingsScreen from "./settings-screen";

/**
 * Settings navigation order and grouping, with real appearance evidence. Renders the whole
 * settings screen (rail + detail) with Amble's charcoal/blue theme at desktop and compact
 * widths, in dark and light, and checks the scope, group and row order the owner asked for.
 */

const visual = vi.hoisted(() => ({
  dark: true,
  desktopApp: false,
  hostWakePolicy: false,
  navigations: [] as string[],
}));

vi.mock("react-native-unistyles", async () => {
  const { darkTheme: dark, lightTheme: light } = await import("@/styles/theme");
  const theme = () => (visual.dark ? dark : light);
  const breakpoint = () => {
    const width = window.innerWidth;
    if (width >= 1200) return "xl";
    if (width >= 992) return "lg";
    if (width >= 600) return "md";
    return "xs";
  };
  const lazy = (styles: unknown) =>
    new Proxy(
      {},
      {
        get: (_target, key) => (styles as (theme: unknown) => object)(theme())[key as never],
        has: (_target, key) => key in (styles as (theme: unknown) => object)(theme()),
        ownKeys: () => Reflect.ownKeys((styles as (theme: unknown) => object)(theme())),
        getOwnPropertyDescriptor: (_target, key) => ({
          ...Object.getOwnPropertyDescriptor((styles as (theme: unknown) => object)(theme()), key),
          configurable: true,
        }),
      },
    );
  return {
    useUnistyles: () => ({
      theme: theme(),
      rt: { breakpoint: breakpoint(), insets: { top: 0, bottom: 0, left: 0, right: 0 } },
    }),
    UnistylesRuntime: new Proxy(
      { themeName: "dark", insets: { top: 0, bottom: 0, left: 0, right: 0 } } as Record<
        string,
        unknown
      >,
      { get: (target, key) => (key in target ? target[key as string] : () => undefined) },
    ),
    StyleSheet: {
      absoluteFill: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      hairlineWidth: 1,
      create: (styles: unknown) => (typeof styles === "function" ? lazy(styles) : styles),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: unknown, rt: unknown) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: { uniProps?: (theme: unknown, rt: unknown) => object } & Record<string, unknown>) {
        const rt = { breakpoint: breakpoint() };
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme(), rt),
          ...uniProps?.(theme(), rt),
        });
      },
  };
});

vi.mock("expo-router", () => {
  const push = (href: string) => visual.navigations.push(`push ${href}`);
  const replace = (href: string) => visual.navigations.push(`replace ${href}`);
  const router = { push, replace, back: () => undefined, dismissTo: () => undefined };
  return {
    useFocusEffect: () => undefined,
    useNavigation: () => ({
      addListener: () => () => undefined,
      setOptions: () => undefined,
      isFocused: () => true,
      goBack: () => undefined,
      navigate: () => undefined,
      dispatch: () => undefined,
      canGoBack: () => false,
      getState: () => undefined,
    }),
    useRootNavigationState: () => undefined,
    router,
    useRouter: () => router,
    usePathname: () => "/settings",
    useLocalSearchParams: () => ({}),
    useGlobalSearchParams: () => ({}),
    useSegments: () => [],
    Redirect: () => null,
    Link: ({ children }: { children?: React.ReactNode }) => children ?? null,
    Stack: Object.assign(() => null, { Screen: () => null }),
  };
});
vi.mock("expo-router/react-navigation", () => ({
  usePreventRemove: () => undefined,
  useFocusEffect: () => undefined,
  useIsFocused: () => true,
  useNavigation: () => ({ setOptions: () => {}, addListener: () => () => {} }),
}));

const HOSTS = vi.hoisted(() => {
  const now = "2026-11-10T00:00:00.000Z";
  const host = (serverId: string, label: string) => ({
    serverId,
    label,
    appearance: {},
    lifecycle: {},
    connections: [],
    preferredConnectionId: null,
    createdAt: now,
    updatedAt: now,
  });
  return [host("studio-pc", "Studio PC"), host("mac-mini", "Mac mini")] as unknown as HostProfile[];
});

// The computer in this fixture can run temporary containers, which adds that row.
// Spies, not a factory: a factory that loads the real module waits on itself through its import
// loop, and the file never starts.
vi.mock("@/runtime/host-features", { spy: true });
vi.mocked(useHostFeature).mockImplementation(
  (_serverId, feature) =>
    feature === "temporaryContainers" || (feature === "hostWakePolicy" && visual.hostWakePolicy),
);
// The sound group belongs to the desktop app, so the tests that check it run as one.
vi.mock("@/desktop/permissions/use-desktop-permissions", () => ({
  useDesktopPermissions: () => ({
    isDesktopApp: visual.desktopApp,
    snapshot: null,
    isRefreshing: false,
    requestingPermission: null,
    testNotificationState: { status: "idle" },
    refreshPermissions: async () => undefined,
    requestPermission: async () => undefined,
    sendTestNotification: async () => undefined,
  }),
}));
// Closes an import loop back into add-host; loading it under importOriginal never finishes.
vi.mock("@/features/native-builds/connected-build/panel", () => ({
  ConnectedBuildPanel: () => null,
  ConnectedBuildView: () => null,
}));
// Listed by hand: the real module imports back into the screen, so importOriginal never finishes.
vi.mock("@/hosts/add-host", () => ({
  useAddHost: () => () => undefined,
  canScanQr: () => false,
  canSearchLocalNetwork: () => false,
}));

const DEFAULT_WIDTH = 1440;
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

async function renderSettings(
  view: SettingsView,
  width: number,
  dark: boolean,
  // A phone shows a section page without the sidebar beside it.
  readyTestId = "settings-sidebar",
) {
  visual.dark = dark;
  // The registry loads from device storage at app start; seed it directly for a fixed fixture.
  (
    getHostRuntimeStore() as unknown as { setHostsAndSync(hosts: HostProfile[]): void }
  ).setHostsAndSync(HOSTS);
  await page.viewport(width, 900);
  await act(async () => {
    renderWithRegistries(
      <div style={{ width, height: 900, display: "flex", background: dark ? "#181B1A" : "#fff" }}>
        <QueryClientProvider client={queryClient}>
          <ToastProvider>
            <AppearanceProvider colorScheme={dark ? "dark" : "light"}>
              <SettingsScreen view={view} onContentLayout={() => {}} />
            </AppearanceProvider>
          </ToastProvider>
        </QueryClientProvider>
      </div>,
    );
  });
  await waitFor(
    () => expect(document.querySelector(`[data-testid="${readyTestId}"]`)).not.toBeNull(),
    {
      timeout: 20_000,
    },
  );
}

function labelPosition(labels: string[], label: string): number {
  return labels.findIndex((entry) => entry.startsWith(label));
}

function railLabels(): string[] {
  const rail = document.querySelector('[data-testid="settings-sidebar"]');
  if (!rail) return [];
  return Array.from(rail.querySelectorAll<HTMLElement>('[role="button"]'))
    .map((element) => (element.getAttribute("aria-label") ?? element.textContent ?? "").trim())
    .filter(Boolean);
}

beforeEach(() => {
  visual.navigations.length = 0;
  visual.desktopApp = false;
  visual.hostWakePolicy = false;
});
afterEach(() => cleanup());

describe("settings order and grouping", () => {
  test("desktop dark: This device, Account, Support with the computer scope collapsed", async () => {
    await renderSettings({ kind: "section", section: "general" }, DEFAULT_WIDTH, true);
    const labels = railLabels();
    const order = [
      "This device",
      "General",
      "Hosts",
      "Appearance",
      "Sidebar",
      "Chat",
      "Notifications",
      "Computers",
      "Account",
      "Amble Cloud",
      "About",
    ];
    const positions = order.map((label) => labelPosition(labels, label));
    expect(
      order.filter((_, index) => positions[index] < 0),
      JSON.stringify(labels),
    ).toEqual([]);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    await page.screenshot({ path: ".vitest-screenshots/settings-order-desktop-device-dark.png" });
  });

  test("desktop dark: computer scope groups the host pages by task", async () => {
    await renderSettings(
      { kind: "host", serverId: "studio-pc", section: "ai" },
      DEFAULT_WIDTH,
      true,
    );
    const labels = railLabels();
    const order = [
      "Daemon",
      "Projects",
      "Containers",
      "AI & Agents",
      "Agent profiles",
      "Tools & prompts",
      "Terminals",
      "Connections",
      "Explore",
    ];
    const positions = order.map((label) => labelPosition(labels, label));
    expect(
      order.filter((_, index) => positions[index] < 0),
      JSON.stringify(labels),
    ).toEqual([]);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    // Amble Tools is part of Tools & prompts; Providers and Usage are tabs of AI & agents.
    expect(labels).not.toContain("Amble Tools");
    expect(labels).not.toContain("Providers");
    expect(labels).not.toContain("Usage");
    await page.screenshot({ path: ".vitest-screenshots/settings-order-desktop-computer-dark.png" });
  });

  test("desktop light", async () => {
    await renderSettings(
      { kind: "host", serverId: "studio-pc", section: "ai" },
      DEFAULT_WIDTH,
      false,
    );
    await page.screenshot({
      path: ".vitest-screenshots/settings-order-desktop-computer-light.png",
    });
  });

  test("desktop light device scope", async () => {
    await renderSettings({ kind: "section", section: "appearance" }, DEFAULT_WIDTH, false);
    await page.screenshot({ path: ".vitest-screenshots/settings-order-desktop-device-light.png" });
  });

  test("compact root lists the same groups in one column", async () => {
    await renderSettings({ kind: "root" }, 390, true);
    await page.screenshot({ path: ".vitest-screenshots/settings-order-compact-dark.png" });
    expect(railLabels()[0]).toBe("This device");
    // This device's rows are rounded like the other groups on a phone.
    const island = page.getByTestId("settings-island-this-device").element();
    expect(Number.parseFloat(getComputedStyle(island).borderTopLeftRadius)).toBeGreaterThan(0);
  });

  test("compact root light", async () => {
    await renderSettings({ kind: "root" }, 390, false);
    await page.screenshot({ path: ".vitest-screenshots/settings-order-compact-light.png" });
  });

  test("search finds a row by its copy and navigates to its destination", async () => {
    await renderSettings({ kind: "section", section: "general" }, DEFAULT_WIDTH, true);
    const input = page.getByTestId("settings-search-input");
    await input.fill("scrollback");
    await expect.element(page.getByTestId("settings-search-results")).toBeVisible();
    await page.screenshot({ path: ".vitest-screenshots/settings-order-search-dark.png" });
    await page.getByTestId("settings-search-result-app-chat").click();
    expect(visual.navigations).toContain("replace /settings/chat");
  });

  test("About still names every connected computer and its version state", async () => {
    await renderSettings({ kind: "section", section: "about" }, DEFAULT_WIDTH, true);
    await waitFor(
      () => expect(page.getByText("Connected hosts", { exact: true }).elements()).toHaveLength(1),
      { timeout: 15_000 },
    );
    expect(page.getByText("Studio PC", { exact: true }).elements().length).toBeGreaterThan(0);
    expect(page.getByText("Mac mini", { exact: true }).elements().length).toBeGreaterThan(0);
  });

  test.each([
    { width: DEFAULT_WIDTH, serverId: "studio-pc", hostWakePolicy: false },
    { width: 390, serverId: "mac-mini", hostWakePolicy: true },
  ])(
    "Daemon shows one Wake card and setup for $serverId at width $width",
    async ({ width, serverId, hostWakePolicy }) => {
      visual.hostWakePolicy = hostWakePolicy;
      await renderSettings(
        { kind: "host", serverId, section: "daemon" },
        width,
        true,
        "host-page-wake-card",
      );
      expect(page.getByTestId("host-page-wake-card").elements()).toHaveLength(1);
      expect(page.getByTestId("host-wake-action").elements()).toHaveLength(1);
      // The Wake button stacks under, or sits beside, the explanation; it never covers it.
      const action = page.getByTestId("host-wake-action").element().getBoundingClientRect();
      const hint = page.getByText("same local network", { exact: false }).element();
      const text = hint.getBoundingClientRect();
      expect(action.top >= text.bottom || action.left >= text.right).toBe(true);
      // A host with access levels keeps Wake setup on Permissions; an older one on this card.
      if (hostWakePolicy) {
        expect(page.getByTestId("host-wake-setup-toggle").elements()).toHaveLength(0);
        cleanup();
        await renderSettings(
          { kind: "host", serverId, section: "permissions" },
          width,
          true,
          "host-options-settings",
        );
      }
      expect(page.getByTestId("host-wake-setup-toggle").elements()).toHaveLength(1);
    },
  );

  test("Notifications renders one master control and keeps the event switches", async () => {
    visual.desktopApp = true;
    await renderSettings({ kind: "section", section: "notifications" }, DEFAULT_WIDTH, true);
    expect(document.querySelector('[data-testid="notifications-master-switch"]')).toBeNull();
    expect(document.querySelector('[data-testid="notifications-master-section"]')).toBeNull();
    await waitFor(() =>
      expect(document.querySelector('[data-testid="notification-mode-radio"]')).not.toBeNull(),
    );
    expect(
      document.querySelector('[data-testid="notifications-event-agentFinished-switch"]'),
    ).not.toBeNull();
    // The former duplicate System group is gone; the one sound group stays above.
    expect(document.querySelector('[data-testid="notification-sound"]')).not.toBeNull();
    await page.screenshot({ path: ".vitest-screenshots/settings-notifications-desktop.png" });
  });

  test("Chat renders the Terminal settings once", async () => {
    visual.desktopApp = true;
    await renderSettings({ kind: "section", section: "chat" }, DEFAULT_WIDTH, true);
    const fields = () => document.querySelectorAll('[aria-label="Terminal scrollback lines"]');
    await waitFor(() => expect(fields().length).toBeGreaterThan(0));
    expect(fields()).toHaveLength(1);
  });

  test("compact Notifications keeps the same one master control", async () => {
    await renderSettings(
      { kind: "section", section: "notifications" },
      390,
      true,
      "notification-settings",
    );
    expect(document.querySelector('[data-testid="notifications-master-switch"]')).toBeNull();
    await waitFor(() =>
      expect(document.querySelector('[data-testid="notification-mode-radio"]')).not.toBeNull(),
    );
    await page.screenshot({ path: ".vitest-screenshots/settings-notifications-compact.png" });
  });

  test("search reaches the AI & agents tabs through their old slugs", async () => {
    await renderSettings({ kind: "section", section: "general" }, DEFAULT_WIDTH, true);
    await page.getByTestId("settings-search-input").fill("usage");
    await page.getByTestId("settings-search-result-host-section-usage").click();
    expect(
      visual.navigations.some((entry) => entry.endsWith("/settings/hosts/studio-pc/usage")),
    ).toBe(true);
  });

  test("scope headers collapse and expand without leaving the page", async () => {
    await renderSettings({ kind: "section", section: "general" }, DEFAULT_WIDTH, true);
    expect(railLabels()).not.toContain("Daemon");
    await page.getByTestId("settings-scope-computer").click();
    await waitFor(() => expect(railLabels()).toContain("Daemon"));
    await page.getByTestId("settings-scope-this-device").click();
    await waitFor(() => expect(railLabels()).not.toContain("Appearance"));
    expect(visual.navigations).toEqual([]);
  });
});

// Keep theme objects referenced so a bundler never tree-shakes the mock's dynamic import.
void darkTheme;
void lightTheme;

// SHOT-TMP
test("shot: agent profiles page", async () => {
  for (const [name, width] of [["desktop", 1280], ["phone", 390]] as const) {
    await renderSettings(
      { kind: "host", serverId: "studio-pc", section: "agent-profiles" },
      width,
      true,
      name === "desktop" ? "settings-sidebar" : "agent-profiles-shared-configuration",
    );
    await new Promise((resolve) => setTimeout(resolve, 4000));
    await page.screenshot({ path: `../../.vitest-screenshots/add-provider-0210/agent-profiles-${name}.png` });
    cleanup();
  }
}, 60_000);
