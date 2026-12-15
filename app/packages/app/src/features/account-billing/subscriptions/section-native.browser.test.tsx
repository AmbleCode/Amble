import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { Theme } from "@/styles/theme";
import { i18n } from "@/i18n/i18next";
import { SubscriptionSection } from "./section.native";

const fixture = vi.hoisted(() => ({
  mode: "dark",
  textScale: 1,
  status: "active",
  policies: [] as { title: string; url: string }[],
}));
vi.mock("react-native", async (original) => {
  const native = await original<typeof import("react-native")>();
  return { ...native, Platform: { ...native.Platform, OS: "android" } };
});
vi.mock("@getpaseo/highlight", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  darkHighlightColors: {},
  lightHighlightColors: {},
}));
vi.mock("lucide-react-native", async () => await import("lucide-react"));
// These unchanged native animation/portal boundaries are outside status recovery.
vi.mock("@/components/ui/loading-spinner", () => ({ LoadingSpinner: () => null }));
vi.mock("@/components/settings/headings/settings-info-tip", () => ({
  SettingsInfoTip: () => null,
}));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => window.innerWidth < 600,
}));
vi.mock("@/features/account-billing/account", async () => ({
  ...(await import("../../../../test-stubs/account")),
  getAccountBridge: () => ({ request: async () => ({ phase: "connected", userId: "tester" }) }),
  getAccountAccessToken: async () => "fixture-access",
  accountServiceConfiguration: () => ({ url: "https://fixture.invalid", key: "public" }),
  subscribeAccountSession: () => () => undefined,
  getAccountSessionGeneration: () => 0,
  isAccountSessionCurrent: (id: string, generation: number) => id === "tester" && generation === 0,
}));
vi.mock("@/features/account-billing/subscriptions/native-store", () => ({
  createNativeStore: () => ({
    start: async () => undefined,
    product: async (id: string) => {
      if (id === "pro") throw new Error("STORE_PRODUCT_UNAVAILABLE");
      return { price: "$50.00" };
    },
    restore: async () => [],
    finish: async () => undefined,
    buy: async () => undefined,
    dispose: () => undefined,
  }),
  openStoreSubscriptions: async () => undefined,
}));
// WebView is a physical-device boundary; policy presentation is unchanged.
vi.mock("@/features/account-billing/subscriptions/policy.native", () => ({
  SubscriptionPolicy: ({ title, url }: { title: string; url: string }) => {
    fixture.policies.push({ title, url });
    return null;
  },
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => {
    const theme = fixture.mode === "dark" ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, size]) => [key, size * fixture.textScale]),
      ) as Theme["fontSize"],
    };
  };
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: Styles | ((theme: Theme) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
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
vi.mock("@/components/adaptive-modal-sheet", async () => ({
  ...(await import("../../../../test-stubs/adaptive-modal-sheet")),
  AdaptiveTextInput: (await import("@/components/adaptive-text-input")).AdaptiveTextInput,
}));

let root: Root;
let container: HTMLDivElement;
afterEach(async () => {
  if (root) await act(async () => root.unmount());
  container?.remove();
  vi.unstubAllGlobals();
});

test.each([
  { width: 1100, mode: "light", textScale: 1, status: "active" },
  { width: 390, mode: "dark", textScale: 1.3, status: "ending" },
  { width: 390, mode: "light", textScale: 1.3, status: "free" },
])(
  "Android subscription recovery is readable at $width px with $status status",
  async (scenario) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    Object.assign(fixture, scenario);
    fixture.policies = [];
    await i18n.changeLanguage("en");
    await page.viewport(scenario.width, 1800);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, input: RequestInit) => {
        const body = JSON.parse(String(input.body));
        if (body.action === "account")
          return Response.json({
            entitlement: {
              tier: "free",
              source: "none",
              ending: false,
              expiresAt: null,
              overlap: false,
              cloudIncluded: false,
            },
            catalog: {
              apple: "pro",
              appleAi: "ai",
              google: "pro",
              googleAi: "ai",
              googleBasePlanId: "monthly",
              googleAiBasePlanId: "monthly",
              termsUrl: "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/",
              privacyUrl: "https://fixture.invalid/privacy",
            },
          });
        return Response.json({
          scope: "account",
          status: fixture.status,
          verified: ["active", "ending"].includes(fixture.status),
        });
      }),
    );
    const { darkTheme, lightTheme } = await import("@/styles/theme");
    document.body.style.margin = "0";
    document.body.style.background = (
      scenario.mode === "dark" ? darkTheme : lightTheme
    ).colors.background;
    container = document.createElement("div");
    container.style.cssText = "padding:20px;max-width:1100px;box-sizing:border-box;margin:auto";
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root.render(<SubscriptionSection />));
    if (scenario.status === "free") {
      await expect
        .element(page.getByRole("button", { name: "Subscription unavailable", exact: true }))
        .toBeDisabled();
      await expect
        .element(page.getByRole("button", { name: "Retry store connection", exact: true }))
        .toBeEnabled();
      await page.getByRole("button", { name: "Choose Amble Pro", exact: true }).click();
      await expect
        .element(page.getByRole("button", { name: "Subscribe — $50.00 / month", exact: true }))
        .toBeEnabled();
    } else {
      await expect
        .element(
          page.getByText(
            scenario.status === "active"
              ? "Your subscription is active for this account."
              : "Your plan is active until the end of the paid period. Renewal is cancelled.",
            { exact: true },
          ),
        )
        .toBeVisible();
      expect(container.textContent).not.toContain("We couldn’t confirm the subscription");
    }
    await expect
      .element(page.getByRole("button", { name: "Manage or cancel in Google Play", exact: true }))
      .toBeEnabled();
    await expect
      .element(page.getByRole("button", { name: "Restore purchases", exact: true }))
      .toBeEnabled();
    expect(fixture.policies).toContainEqual({
      title: "Subscription terms",
      url: "https://www.amblecode.com/legal/eula.html",
    });
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(scenario.width);
    await page.screenshot({
      element: container,
      path: `../../../../../../../output/eula-page-20261010/native-${scenario.status}-${scenario.width}.png`,
    });
  },
);
