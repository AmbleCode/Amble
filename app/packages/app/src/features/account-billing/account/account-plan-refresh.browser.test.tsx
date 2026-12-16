import { RetainedPanelActivity } from "@/components/retained-panel";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AccountBridge, AccountStatus } from "@/desktop/host";
import type { Theme } from "@/styles/theme";
import { AccountSubscriptionSummary } from "../subscriptions/account-subscription";
import { usageFixture } from "../account-usage/fixtures";
import { AccountSection, type AccountSignInBridge } from "./index";

vi.mock("@/constants/platform", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/constants/platform")>();
  return { ...original, isDev: false };
});

const planFixture = vi.hoisted(() => ({ reader: vi.fn(), textScale: 1, mode: "dark" }));
vi.mock("../account-usage/transport", () => ({ readAccountUsage: planFixture.reader }));
vi.mock("@/features/account-billing/account-usage", async () => import("../account-usage/query"));

vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHosts: () => [],
  useHostMutations: () => ({ enrollAccountHost: vi.fn() }),
  getHostRuntimeStore: () => ({ enrollAccountHost: vi.fn() }),
}));
vi.mock("@/hooks/use-is-local-daemon", () => ({
  useLocalDaemonServerId: () => null,
  useIsLocalDaemon: () => false,
  useLocalDaemonServerIdState: () => ({ status: "resolved", serverId: null }),
}));
vi.mock("react-native-unistyles", async (importOriginal) => {
  try {
    const original = await importOriginal<typeof import("react-native-unistyles")>();
    const { darkTheme, lightTheme } = await import("@/styles/theme");
    const currentTheme = () => {
      const theme = planFixture.mode === "light" ? lightTheme : darkTheme;
      return {
        ...theme,
        fontSize: Object.fromEntries(
          Object.entries(theme.fontSize).map(([key, value]) => [
            key,
            value * planFixture.textScale,
          ]),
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
  } catch (error) {
    console.error("[mock-factory react-native-unistyles]", (error as Error)?.stack ?? error);
    throw error;
  }
});
vi.mock("react-native-svg", () => ({
  SvgXml: () => null,
  Defs: () => null,
  LinearGradient: () => null,
  Rect: () => null,
  Stop: () => null,
  default: ({
    children,
    width,
    height,
    viewBox,
  }: React.PropsWithChildren<{ width: number; height: number; viewBox: string }>) => (
    <svg width={width} height={height} viewBox={viewBox}>
      {children}
    </svg>
  ),
  Path: (props: React.SVGProps<SVGPathElement>) => <path {...props} />,
}));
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
vi.mock("./runtime", () => ({
  getAccountBridge: () => undefined,
  getAccountAccessToken: async () => null,
  accountServiceConfiguration: () => null,
  getAccountSessionGeneration: () => 0,
  isAccountSessionCurrent: () => false,
  supportsAccountProviders: true,
  supportsAppleSignIn: true,
}));
vi.mock("@/components/settings/headings/settings-section", () => ({
  SettingsSection: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
  SettingsBlock: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));
function makeBridge(
  request: AccountBridge["request"],
  signInWithPassword?: AccountSignInBridge["signInWithPassword"],
  verificationRequired?: AccountSignInBridge["verificationRequired"],
): AccountSignInBridge {
  return { request, signInWithPassword, verificationRequired };
}

function renderAccountPlan(account: AccountStatus) {
  return <AccountSubscriptionSummary key={account.userId} accountIdentity={account.userId} />;
}

test.each([
  { width: 320, scale: 1.5, mode: "dark" },
  { width: 1280, scale: 1, mode: "light" },
])(
  "Account opening and return refresh cached Free to Pro at $width px",
  async ({ width, scale, mode }) => {
    planFixture.mode = mode;
    planFixture.textScale = scale;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const signedIn: AccountStatus = {
      phase: "connected",
      userId: "11111111-1111-4111-8111-111111111111",
      email: "private@example.test",
      provider: "google",
      code: null,
      message: "Connected",
    };
    const bridge = makeBridge(vi.fn(async () => signedIn));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const key = ["account-usage", signedIn.userId, 0];
    client.setQueryData(key, { ...usageFixture(signedIn.userId!), tier: "free" });
    planFixture.reader.mockReset();
    planFixture.reader.mockResolvedValue({ ...usageFixture(signedIn.userId!), tier: "premium" });
    const container = document.createElement("div");
    container.style.width = `${width}px`;
    document.body.append(container);
    const root = createRoot(container);
    const surface = (active = true) => (
      <QueryClientProvider client={client}>
        <RetainedPanelActivity active={active}>
          <AccountSection bridge={bridge} renderIdentityDetail={renderAccountPlan} />
        </RetainedPanelActivity>
      </QueryClientProvider>
    );
    try {
      await page.viewport(width, 1100);
      await act(async () => root.render(surface()));
      await expect.element(page.getByText("Amble Premium", { exact: true })).toBeVisible();
      expect(planFixture.reader).toHaveBeenCalledTimes(1);
      await act(async () => root.render(surface(false)));
      client.setQueryData(key, { ...usageFixture(signedIn.userId!), tier: "free" });
      await act(async () => root.render(surface()));
      await expect.element(page.getByText("Amble Premium", { exact: true })).toBeVisible();
      expect(planFixture.reader).toHaveBeenCalledTimes(2);
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
      const identity = container.querySelector('[data-testid="account-identity"]')!;
      expect(
        identity.contains(container.querySelector('[data-testid="account-subscription"]')),
      ).toBe(true);
      await page.screenshot({
        element: container,
        path: `../../../../../../../output/account-plan-auto-refresh-20261013/account-pro-${width}-${mode}.png`,
      });
      await act(async () => root.render(surface(false)));
      planFixture.reader.mockRejectedValue(new Error("ACCOUNT_AUTH_REQUIRED"));
      await act(async () => root.render(surface()));
      await expect
        .poll(() => container.querySelector('[data-testid="account-subscription"]'))
        .toBeNull();
      await expect.element(page.getByText("Signed in with Google")).toBeVisible();
    } finally {
      await act(async () => root.unmount());
      container.remove();
      client.clear();
      planFixture.mode = "dark";
      planFixture.textScale = 1;
      vi.unstubAllGlobals();
    }
  },
);
