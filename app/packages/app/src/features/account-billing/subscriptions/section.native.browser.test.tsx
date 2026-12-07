import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { Theme } from "@/styles/theme";
import { i18n } from "@/i18n/i18next";
import type { Purchase } from "./controller";
import { SubscriptionSection } from "./section.native";

const fixture = vi.hoisted(() => ({
  mode: "dark",
  textScale: 1.3,
  platform: "android",
  status: "active",
  verified: true,
  verifyFailure: null as string | null,
  userId: "native-browser-account",
  generation: 0,
  missingProduct: true,
  buy: vi.fn(async () => undefined),
  finish: vi.fn(async () => undefined),
  manage: vi.fn(),
  restore: vi.fn(async (): Promise<Purchase[]> => []),
  requests: [] as string[],
}));

/**
 * The plan the server reports with every account-scoped reply (`entitlement`). The card offers a
 * purchase from this projection alone, so a fixture that reports an active store plan has to
 * report the matching held plan as well.
 */
const entitlementFor = (status: string) => ({
  tier: status === "free" ? "free" : "premium",
  source: status === "free" ? "none" : "google",
  ending: status === "ending",
  expiresAt: status === "ending" ? Date.UTC(2027, 0, 15) : null,
  overlap: false,
  cloudIncluded: false,
});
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
    product: async () => {
      if (fixture.missingProduct) throw new Error("STORE_PRODUCT_UNAVAILABLE");
      return { price: "$15.00" };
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
});

test.each([
  { platform: "android", status: "active", terms: "https://www.amblecode.com/legal/eula.html" },
  {
    platform: "android",
    status: "ending",
    terms: "https://www.amblecode.com/legal/eula.html",
  },
  { platform: "android", status: "free", terms: "https://www.amblecode.com/legal/eula.html" },
])(
  "native $platform $status status survives absent Pro SKU and retains policy/recovery",
  async ({ platform, status, terms }) => {
    Object.assign(fixture, {
      platform,
      status,
      verified: true,
      missingProduct: true,
      requests: [],
    });
    fixture.buy.mockClear();
    fixture.finish.mockClear();
    fixture.manage.mockClear();
    await i18n.changeLanguage("en");
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(390, 1400);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, input: RequestInit) => {
        const body = JSON.parse(String(input.body));
        fixture.requests.push(body.action);
        if (body.action === "account")
          return Response.json({
            entitlement: entitlementFor(status),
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
        return Response.json({
          verified: true,
          scope: "account",
          status: fixture.status,
          tier: "ai",
          entitlement: entitlementFor(fixture.status),
        });
      }),
    );
    const { darkTheme } = await import("@/styles/theme");
    document.body.style.margin = "0";
    document.body.style.background = darkTheme.colors.background;
    container = document.createElement("div");
    container.style.cssText = "padding:16px;box-sizing:border-box;max-width:390px;margin:auto";
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root.render(<SubscriptionSection />));
    await expect.poll(() => fixture.requests.includes("status")).toBe(true);
    if (status !== "free") {
      await expect
        .poll(() => container.textContent)
        .toContain(
          status === "active"
            ? "Your subscription is active for this account"
            : "Renewal is cancelled",
        );
      expect(container.querySelector('[data-testid="account-subscription-buy"]')).toBeNull();
      expect(container.textContent).not.toContain("Retry store connection");
    } else {
      const checkout = container.querySelector('[data-testid="account-subscription-buy"]');
      expect(checkout?.getAttribute("aria-disabled")).toBe("true");
      expect(container.textContent).toContain("Retry store connection");
      fixture.missingProduct = false;
      await act(async () =>
        page.getByRole("button", { name: "Retry store connection", exact: true }).click(),
      );
      await expect
        .poll(
          () => container.querySelector('[data-testid="account-subscription-buy"]')?.textContent,
        )
        .toContain("Subscribe — $15.00");
      expect(
        container
          .querySelector('[data-testid="account-subscription-buy"]')
          ?.getAttribute("aria-disabled"),
      ).not.toBe("true");
    }
    expect(fixture.buy).not.toHaveBeenCalled();
    expect(fixture.finish).not.toHaveBeenCalled();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
    // Capture the complete settled component after retry scrolled its lower controls.
    window.scrollTo(0, 0);
    await page.viewport(
      390,
      Math.max(1400, Math.ceil(container.getBoundingClientRect().height) + 32),
    );
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    await page.screenshot({
      element: container,
      path: `../../../../../../../output/account-plan-auto-refresh-20261013/native-sku-${platform}-${status}.png`,
    });
    await act(async () =>
      page.getByRole("button", { name: "Subscription terms", exact: true }).click(),
    );
    await expect
      .poll(() =>
        document.querySelector('[data-testid="policy-webview"]')?.getAttribute("data-url"),
      )
      .toBe(terms);
    await act(async () =>
      page.getByRole("button", { name: "Close Subscription terms", exact: true }).click(),
    );
  },
);

test.each([390, 1000])(
  "native receipt recovery stays truthful and readable at %spx",
  async (width) => {
    await i18n.changeLanguage("en");
    Object.assign(fixture, {
      userId: `receipt-recovery-${width}`,
      platform: "android",
      status: "active",
      verified: false,
      verifyFailure: "STORE_PURCHASE_MISMATCH",
      missingProduct: false,
      requests: [],
    });
    fixture.buy.mockClear();
    fixture.finish.mockClear();
    fixture.manage.mockClear();
    fixture.restore.mockResolvedValue([
      {
        id: "77",
        productId: "monthly-ai",
        purchaseState: "purchased",
        purchaseToken: "fixture-proof",
      },
    ]);
    await i18n.changeLanguage("en");
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 1400);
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
        if (body.action === "verify")
          return fixture.verifyFailure
            ? Response.json({ code: fixture.verifyFailure }, { status: 403 })
            : Response.json({
                verified: true,
                scope: "account",
                status: "active",
                entitlement: entitlementFor("active"),
              });
        return Response.json({
          verified: fixture.verified,
          scope: "account",
          status: fixture.status,
          entitlement: entitlementFor(fixture.status),
        });
      }),
    );
    const { darkTheme } = await import("@/styles/theme");
    document.body.style.margin = "0";
    document.body.style.background = darkTheme.colors.background;
    container = document.createElement("div");
    container.style.cssText = `padding:16px;box-sizing:border-box;max-width:${width}px;margin:auto`;
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root.render(<SubscriptionSection />));
    await expect
      .poll(() => container.textContent)
      .toContain(i18n.t("mobileSubscriptionRead.unavailable"));
    expect(container.textContent).toContain("STORE_UNVERIFIED");
    expect(container.textContent).not.toContain("Your subscription is active");
    const checkout = () => container.querySelector('[data-testid="account-subscription-buy"]');
    await expect.poll(checkout).toBeNull();
    fixture.status = "free";
    await act(async () =>
      page
        .getByRole("button", { name: i18n.t("mobileSubscriptionRead.retry"), exact: true })
        .click(),
    );
    await expect.element(page.getByTestId("account-subscription-buy")).toBeEnabled();
    await act(async () =>
      page.getByRole("button", { name: "Restore purchases", exact: true }).click(),
    );
    await expect
      .poll(() => container.textContent)
      .toContain("Sign in to the Amble account used for the purchase");
    expect(fixture.requests.filter((action) => action === "verify")).toHaveLength(1);
    expect(fixture.buy).not.toHaveBeenCalled();
    // A terminal refusal is finished in the store so it stops being redelivered.
    expect(fixture.finish).toHaveBeenCalledOnce();
    expect(fixture.finish).toHaveBeenCalledWith(expect.objectContaining({ id: "77" }));
    expect(checkout()?.getAttribute("aria-disabled")).toBe("true");
    expect(container.textContent).not.toContain("STORE_PURCHASE_MISMATCH");
    expect(container.textContent).toContain("Manage or cancel in Google Play");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    window.scrollTo(0, 0);
    await page.viewport(
      width,
      Math.max(1400, Math.ceil(container.getBoundingClientRect().height) + 32),
    );
    await page.screenshot({
      element: container,
      path: `../../../../../../../output/account-plan-auto-refresh-20261013/native-receipt-recovery-${width}.png`,
    });
    fixture.verifyFailure = null;
    await act(async () =>
      page.getByRole("button", { name: "Restore purchases", exact: true }).click(),
    );
    await expect.poll(() => container.textContent).toContain("Your subscription is active");
    // One finish acknowledges the refused foreign transaction; the second commits the restore.
    expect(fixture.finish).toHaveBeenCalledTimes(2);
    expect(checkout()).toBeNull();
    expect(fixture.buy).not.toHaveBeenCalled();
  },
);
