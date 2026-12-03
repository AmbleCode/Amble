import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { Theme } from "@/styles/theme";
import { i18n } from "@/i18n/i18next";
import type { Purchase } from "./controller";
import { forgetLastKnown } from "./section.native";
import { SubscriptionSection } from "./section.ios";

const fixture = vi.hoisted(() => ({
  mode: "dark",
  textScale: 1.3,
  platform: "ios",
  status: "active",
  verified: true,
  verifyFailure: null as string | null,
  userId: "native-browser-account",
  generation: 0,
  missingProduct: true,
  buy: vi.fn(),
  finish: vi.fn(),
  manage: vi.fn(),
  restore: vi.fn(async (): Promise<Purchase[]> => []),
  requests: [] as string[],
}));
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
vi.mock("@/features/account-billing/account", () => ({
  getAccountBridge: () => ({
    request: async () => ({ phase: "connected", userId: fixture.userId }),
  }),
  subscribeAccountSession: () => () => undefined,
  getAccountSessionGeneration: () => fixture.generation,
  isAccountSessionCurrent: (userId: string, generation: number) =>
    userId === fixture.userId && generation === fixture.generation,
  getAccountAccessToken: async () => "fixture-token",
  accountServiceConfiguration: () => ({ url: "https://fixture.invalid", key: "fixture-public" }),
}));
vi.mock("@/features/account-billing/subscriptions/native-store", () => ({
  createNativeStore: () => ({
    start: async () => undefined,
    product: async (id: string) => {
      if (fixture.missingProduct) throw new Error("STORE_PRODUCT_UNAVAILABLE");
      return { price: id === "monthly-ai" ? "99,99 €" : "14,99 €" };
    },
    buy: fixture.buy,
    finish: fixture.finish,
    restore: fixture.restore,
    dispose: () => undefined,
  }),
  openStoreSubscriptions: fixture.manage,
}));
// The native WebView boundary is unchanged; retain the actual policy button/modal.
vi.mock("react-native-webview", () => ({
  WebView: ({ source }: { source: { uri: string } }) => (
    <div data-testid="policy-webview" data-url={source.uri} />
  ),
}));
// Adapt the unchanged closed native tooltip boundary; purchase controls remain real.
vi.mock("@/components/ui/tooltip", () => ({
  Tooltip: ({ children }: { children: React.ReactNode }) => children,
  TooltipTrigger: ({ children }: { children: React.ReactNode }) => children,
  TooltipContent: () => null,
}));
vi.mock("lucide-react-native", async () => import("lucide-react"));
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

let root: Root;
let container: HTMLDivElement;
afterEach(async () => {
  if (root) await act(async () => root.unmount());
  container?.remove();
  vi.unstubAllGlobals();
  forgetLastKnown();
});

test.each([
  { width: 320, mode: "dark", textScale: 1.5 },
  { width: 390, mode: "dark", textScale: 1.3 },
  { width: 820, mode: "light", textScale: 1 },
  { width: 1180, mode: "light", textScale: 1 },
])("iOS prices appear on both cards before selection at $width px", async (scenario) => {
  Object.assign(fixture, scenario, {
    platform: "ios",
    status: "free",
    verified: true,
    missingProduct: false,
    requests: [],
  });
  fixture.buy.mockClear();
  fixture.finish.mockClear();
  await i18n.changeLanguage("en");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(scenario.width, 1400);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, input: RequestInit) => {
      const body = JSON.parse(String(input.body));
      fixture.requests.push(body.action);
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
            apple: "monthly",
            appleAi: "monthly-ai",
            google: "monthly",
            googleAi: "monthly-ai",
            googleBasePlanId: "monthly",
            googleAiBasePlanId: "monthly",
            termsUrl: "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/",
            privacyUrl: "https://www.amblecode.com/privacy.html",
          },
        });
      if (body.action === "prepare")
        return Response.json({ bindingId: "binding", productId: "monthly-ai" });
      return Response.json({ scope: "account", status: "free" });
    }),
  );
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  document.body.style.margin = "0";
  document.body.style.background = (
    scenario.mode === "dark" ? darkTheme : lightTheme
  ).colors.background;
  container = document.createElement("div");
  container.style.cssText = `padding:16px;box-sizing:border-box;max-width:${scenario.width}px;margin:auto`;
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<SubscriptionSection />));
  const pro = () => container.querySelector('[data-testid="account-subscription-plan-premium"]');
  const ai = () => container.querySelector('[data-testid="account-subscription-plan-ai"]');
  await expect.poll(() => pro()?.textContent).toContain("14,99 € / month");
  await expect.poll(() => ai()?.textContent).toContain("99,99 € / month");
  expect(container.textContent).toContain("Manage or cancel in the App Store");
  expect(fixture.buy).not.toHaveBeenCalled();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(scenario.width);
  await page.viewport(
    scenario.width,
    Math.max(1400, Math.ceil(container.getBoundingClientRect().height) + 32),
  );
  await page.screenshot({
    element: container,
    path: `../../../../../../../output/ios-subscription-latency-20261101/cards-${scenario.width}-${scenario.mode}.png`,
  });
  await act(async () =>
    page.getByRole("button", { name: "Choose Amble Pro", exact: true }).click(),
  );
  await expect
    .element(page.getByRole("button", { name: "Subscribe — 99,99 € / month", exact: true }))
    .toBeEnabled();
  expect(pro()?.textContent).toContain("14,99 € / month");
  expect(ai()?.textContent).toContain("99,99 € / month");
  expect(fixture.buy).not.toHaveBeenCalled();
  const checkout = ai()?.querySelector('[data-testid="account-subscription-buy"]');
  expect(checkout?.textContent).toBe("Subscribe — 99,99 € / month");
  expect(container.querySelectorAll('[data-testid="account-subscription-buy"]')).toHaveLength(1);
  const prepares = () => fixture.requests.filter((action) => action === "prepare").length;
  const warmed = prepares();
  await act(async () =>
    page.getByRole("button", { name: "Subscribe — 99,99 € / month", exact: true }).click(),
  );
  await expect.poll(() => fixture.buy.mock.calls.length).toBe(1);
  expect(fixture.buy).toHaveBeenCalledWith("monthly-ai", "binding", "monthly");
  expect(prepares()).toBe(warmed);
  expect(document.body.textContent).toContain(
    "Your subscription applies to your account. No computer connection is needed to subscribe.",
  );
  expect(document.body.textContent).not.toContain("Subscribe with the account your Amble Host");
});
