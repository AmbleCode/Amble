import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AccountBridge } from "@/desktop/host";
import type { Theme } from "@/styles/theme";
import { AccountSettingsPage } from "@/screens/settings/account-page";
import { BillingSettingsPage } from "@/screens/settings/billing-page";
import { usageFixture, freeUsageFixture } from "@/features/account-billing/account-usage/fixtures";

const accountFixture = vi.hoisted(() => ({ bridge: undefined as AccountBridge | undefined }));
const router = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  back: vi.fn(),
  canGoBack: () => false,
}));
vi.mock("expo-router", () => ({
  router,
  useRouter: () => router,
  usePathname: () => "/settings/account",
  useLocalSearchParams: () => ({}),
  useGlobalSearchParams: () => ({}),
  useSegments: () => [],
  useFocusEffect: () => undefined,
}));
vi.mock("@/features/account-billing/subscriptions/availability/index", () => ({
  areInAppSubscriptionsEnabled: () => false,
}));
vi.mock("@/features/account-billing/subscriptions", () => ({
  SubscriptionSection: () => {
    throw new Error("iOS purchase owner mounted");
  },
  AccountSubscriptionSummary: () => {
    throw new Error("iOS plan badge mounted");
  },
  BillingOverview: () => {
    throw new Error("iOS billing overview mounted");
  },
  useUpgrade: () => ({ status: null, currentTier: null }),
}));
// Cloud usage has its own suite; here the account has no Cloud client to read.
vi.mock("@/features/cloud/cloud-workspaces", () => ({
  CloudClientError: class extends Error {
    readonly code: string;
    constructor(code: string) {
      super(code);
      this.code = code;
    }
  },
  createDefaultCloudWorkspacesClient: () => null,
}));
vi.mock("@/constants/platform", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/constants/platform")>();
  return { ...original, isDev: false };
});

const planFixture = vi.hoisted(() => ({ reader: vi.fn(), textScale: 1, mode: "dark" }));
vi.mock("@/features/account-billing/account-usage/transport", () => ({
  readAccountUsage: planFixture.reader,
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHostRegistryLoaded: () => true,
  useHostRegistryStatus: () => "ready",
  useHostRuntimeConnectionStatus: () => "offline",
  useHostRuntimeConnectionStatuses: () => ({}),
  useHostRuntimeLastError: () => null,
  useHostRuntimeAgentDirectoryStatus: () => "ready",
  useHostRuntimeConnectionWarnings: () => [],
  useHostRuntimeIsInitialConnectionPending: () => false,
  useHostRuntimeIsDirectoryLoading: () => false,
  getHostRuntimeConnectionStatusSince: () => null,
  isHostRuntimeConnected: () => false,
  isHostRuntimeDirectoryLoading: () => false,
  shouldShowHostRuntimeConnectionWarning: () => false,

  useHosts: () => [],
  useHostRuntimeSnapshot: () => null,
  useHostRuntimeIsConnected: () => false,
  useHostRuntimeClient: () => null,
  useHostMutations: () => ({ enrollAccountHost: vi.fn() }),
  getHostRuntimeStore: () => ({ enrollAccountHost: vi.fn() }),
}));
vi.mock("@/hooks/use-is-local-daemon", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-is-local-daemon")>()),
  useLocalDaemonServerId: () => null,
  useLocalDaemonServerIdState: () => ({ status: "resolved", serverId: null }),
}));
vi.mock("react-native-unistyles", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-native-unistyles")>();
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const currentTheme = () => {
    const theme = planFixture.mode === "light" ? lightTheme : darkTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, value]) => [key, value * planFixture.textScale]),
      ) as typeof theme.fontSize,
    };
  };
  return {
    ...original,
    withUnistyles: (Component: React.ComponentType<Record<string, unknown>>) =>
      function ThemedComponent({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: Theme) => Record<string, unknown>;
      }) {
        return <Component {...props} {...uniProps?.(currentTheme())} />;
      },
    StyleSheet: {
      ...original.StyleSheet,
      create: (styles: unknown) =>
        typeof styles === "function"
          ? new Proxy({}, { get: (_target, key) => styles(currentTheme())[key] })
          : styles,
    },
  };
});
vi.mock("lucide-react-native", async () => import("lucide-react"));
const desktop = vi.hoisted(() => ({
  opener: null as { openUrl: (url: string) => Promise<void> } | null,
}));
vi.mock("@/desktop/host", () => ({
  getDesktopHost: () => (desktop.opener ? { opener: desktop.opener } : null),
  isElectronRuntime: () => desktop.opener !== null,
  isElectronRuntimeMac: () => false,
  getInstalledDesktopAppVersion: () => null,
  getDesktopWindowChromeMode: () => null,
}));
vi.mock("@/features/account-billing/account/runtime", () => ({
  getAccountBridge: () => accountFixture.bridge,
  getAccountAccessToken: async () => null,
  accountServiceConfiguration: () => null,
  getAccountSessionGeneration: () => 0,
  isAccountSessionCurrent: () => true,
  supportsAccountProviders: true,
  supportsAppleSignIn: true,
}));
test.each([
  { width: 320, scale: 1.5, mode: "dark", free: false },
  { width: 390, scale: 1, mode: "light", free: false },
  { width: 820, scale: 1, mode: "light", free: false },
  { width: 1180, scale: 1.3, mode: "dark", free: false },
  { width: 390, scale: 1, mode: "dark", free: true },
])(
  "iOS account keeps identity and guarded deletion, and Billing keeps usage, without subscriptions at $width px (Free: $free)",
  async ({ width, scale, mode, free }) => {
    planFixture.mode = mode;
    planFixture.textScale = scale;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const userId = "11111111-1111-4111-8111-111111111111";
    const request = vi.fn(async () => ({
      phase: "connected" as const,
      userId,
      email: "private@example.test",
      provider: "google" as const,
      code: null,
      message: "Connected",
    }));
    accountFixture.bridge = { request, deletion: vi.fn(async () => ({ phase: "none" as const })) };
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    planFixture.reader.mockReset();
    planFixture.reader.mockResolvedValue(free ? freeUsageFixture(userId) : usageFixture(userId));
    const container = document.createElement("div");
    container.style.width = width + "px";
    container.style.padding = "16px";
    container.style.boxSizing = "border-box";
    container.style.backgroundColor = mode === "dark" ? "#171717" : "#ffffff";
    document.body.append(container);
    const root = createRoot(container);
    try {
      await page.viewport(width, 1400);
      await act(async () =>
        root.render(
          <QueryClientProvider client={client}>
            <AccountSettingsPage />
          </QueryClientProvider>,
        ),
      );
      await expect.element(page.getByText("Signed in with Google")).toBeVisible();
      // Usage moved to Settings > Billing; Account keeps identity and deletion.
      expect(container.textContent).not.toMatch(/hosted usage/i);
      await expect
        .element(page.getByRole("button", { name: "Delete Amble account", exact: true }))
        .toBeVisible();
      await act(async () =>
        root.render(
          <QueryClientProvider client={client}>
            <BillingSettingsPage />
          </QueryClientProvider>,
        ),
      );
      await expect.element(page.getByText("Hosted Usage", { exact: true })).toBeVisible();
      await expect.poll(() => planFixture.reader.mock.calls.length).toBeGreaterThan(0);
      expect(container.textContent).not.toMatch(
        /subscription|upgrade|subscribe|restore purchases|desktop/i,
      );
      expect(container.querySelector('[data-testid="account-membership-panel"]')).toBeNull();
      expect(container.querySelector('[data-testid="account-subscription"]')).toBeNull();
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
      // Free has no hosted usage meters; hosted voice is gone on every plan.
      if (!free) {
        await expect.element(page.getByText("Relay data", { exact: true })).toBeVisible();
      } else {
        expect(container.textContent).not.toMatch(/Remote viewing|Relay data|Relay requests/);
      }
      expect(container.textContent).not.toContain("Voice");
      await page.screenshot({
        element: container,
        path:
          "../../../../../../output/ios-account-no-subscriptions-20261030/account-" +
          width +
          "-" +
          mode +
          (free ? "-free" : "-paid") +
          ".png",
      });
      expect(accountFixture.bridge.deletion).toHaveBeenCalledWith({ action: "status" });
      expect(accountFixture.bridge.deletion).not.toHaveBeenCalledWith(
        expect.objectContaining({ action: "prepare" }),
      );
      expect(accountFixture.bridge.deletion).not.toHaveBeenCalledWith(
        expect.objectContaining({ action: "request" }),
      );
    } finally {
      await act(async () => root.unmount());
      container.remove();
      client.clear();
      accountFixture.bridge = undefined;
      vi.unstubAllGlobals();
    }
  },
);
