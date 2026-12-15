import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { Theme } from "@/styles/theme";
import { i18n } from "@/i18n/i18next";
import { BillingOverview } from "./billing-overview";
import { SubscriptionSection } from "./section";

const fixture = vi.hoisted(() => ({
  mode: "dark",
  textScale: 1,
  signIn: vi.fn(),
  upgrade: {} as Record<string, unknown>,
}));
vi.mock("@getpaseo/highlight", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  darkHighlightColors: {},
  lightHighlightColors: {},
}));
vi.mock("lucide-react-native", async () => await import("lucide-react"));
vi.mock("@/features/account-billing/account", async () => ({
  ...(await import("../../../../test-stubs/account")),
  getAccountBridge: () => undefined,
}));
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<typeof import("@/constants/layout")>()),
  isCompactBreakpoint: (breakpoint?: string) => breakpoint === "xs" || breakpoint === "sm",
  useIsCompactFormFactor: () => window.innerWidth < 600,
}));
vi.mock("./upgrade", async (original) => ({
  ...(await original<typeof import("./upgrade")>()),
  useUpgrade: () => ({
    known: true,
    bridge: {},
    connected: false,
    available: true,
    status: { monthlyAmounts: { premium: 1500, ai: 5000 }, aiAvailable: true },
    currentTier: "free",
    cancelAtPeriodEnd: false,
    paidUntil: null,
    upgradeQuote: null,
    referral: null,
    referralBusy: false,
    error: null,
    busy: null,
    managing: false,
    checkout: vi.fn(),
    upgrade: vi.fn(),
    cancel: vi.fn(),
    redeem: vi.fn(),
    ...fixture.upgrade,
  }),
}));
// Render shipped components and palettes with a theme adapter, as other browser fixtures do.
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
// Stubbed by name: importing the real sheet module from its own mock never settles here.
vi.mock("@/components/adaptive-modal-sheet", async () => ({
  ...(await import("../../../../test-stubs/adaptive-modal-sheet")),
  AdaptiveTextInput: (await import("@/components/adaptive-text-input")).AdaptiveTextInput,
  AdaptiveModalSheet: () => null,
  FULL_SHEET_SNAP_POINTS: ["92%"],
  SHEET_HORIZONTAL_PADDING_SCALE: 6,
  SheetBackground: () => null,
  SheetHandle: () => null,
  SheetDragArea: () => null,
  SheetBottomInset: () => null,
  SheetHeaderIconButton: () => null,
  SheetHeaderSubtitle: () => null,
  SheetHeaderView: () => null,
  InlineHeaderView: () => null,
  SheetFooter: () => null,
}));

let root: Root;
let container: HTMLDivElement;
afterEach(async () => {
  fixture.upgrade = {};
  if (root) await act(async () => root.unmount());
  container?.remove();
  vi.unstubAllGlobals();
});

test.each([390, 1100])(
  "store membership keeps the plan summary without purchase controls at %ipx",
  async (width) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const previous = window.paseoDesktop;
    window.paseoDesktop = { distribution: "mac-app-store-host" };
    fixture.mode = "dark";
    fixture.textScale = 1;
    const { darkTheme } = await import("@/styles/theme");
    await page.viewport(width, 900);
    container = document.createElement("div");
    container.style.width = `${width}px`;
    container.style.boxSizing = "border-box";
    container.style.padding = "20px";
    container.style.background = darkTheme.colors.background;
    container.style.color = darkTheme.colors.foreground;
    container.style.fontFamily = darkTheme.fontFamily.ui;
    document.body.append(container);
    root = createRoot(container);
    try {
      await act(async () =>
        root.render(
          <SubscriptionSection
            summary={React.createElement("span", null, "Amble Pro")}
            onSignIn={fixture.signIn}
          />,
        ),
      );
      expect(container.textContent).toContain("Membership");
      expect(container.textContent).toContain("Amble Pro");
      expect(container.textContent).toContain("Purchases are unavailable in this edition.");
      expect(container.querySelector('[data-testid="account-upgrade-plans"]')).toBeNull();
      expect(container.textContent).not.toContain("secure checkout");
      expect(container.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({
        element: container,
        path: `../../../../../../../output/mac-store-host-20261024/membership-store-${width}-dark-r2.png`,
      });
    } finally {
      if (previous === undefined) delete window.paseoDesktop;
      else window.paseoDesktop = previous;
    }
  },
);

test.each([
  { width: 1100, mode: "light", textScale: 1 },
  { width: 390, mode: "dark", textScale: 1.3 },
])("membership limits remain readable at $width px", async ({ width, mode, textScale }) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  Object.assign(fixture, { mode, textScale });
  fixture.signIn.mockClear();
  await i18n.changeLanguage("en");
  await page.viewport(width, width < 600 ? 1800 : 1000);
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  document.body.style.margin = "0";
  document.body.style.background = (mode === "dark" ? darkTheme : lightTheme).colors.background;
  container = document.createElement("div");
  container.style.cssText = "padding:20px;max-width:1100px;box-sizing:border-box;margin:auto";
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<SubscriptionSection onSignIn={fixture.signIn} />));
  for (const text of [
    "Work from anywhere",
    "Adds a cloud computer",
    "Your apps and desktop away from home, up to 20 hours a month",
    "Everything in Amble Premium, plus:",
  ]) {
    expect(container.textContent).toContain(text);
  }
  expect(container.textContent).not.toContain("backup video");
  await page.screenshot({
    element: container,
    path: `../../../../../../../output/free-remote-time-20261020/membership-${width}-${mode}-${textScale}.png`,
  });
  await act(async () => page.getByRole("button", { name: "See all limits", exact: true }).click());
  for (const text of [
    "remote app previews and desktop need Amble Premium or above",
    "Viewing on your local network has no time limit",
    "Up to 20 hours a month of remote viewing",
    "Up to 45 hours a month of remote viewing",
    "Speak your messages instead of typing, 15 minutes a day",
    "50 GB of app relay data a month per account",
    "100 GB of app relay data a month per account",
    "10 GB a month of backup video",
    "20 GB a month of backup video",
    "Direct video does not use the backup video allowance",
    "Heavy relay traffic may reach a separate request limit before the GB figure",
    "each recording uses at least ten seconds",
  ]) {
    expect(container.textContent).toContain(text);
  }
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  await page.screenshot({
    element: container,
    path: `../../../../../../../output/free-remote-time-20261020/membership-${width}-${mode}-${textScale}.png`,
  });
  await act(async () => page.getByRole("button", { name: "Sign in", exact: true }).click());
  expect(fixture.signIn).toHaveBeenCalledOnce();
});

/** A signed-in account on a server that sells Business, the state that used to show the offer. */
const SELLING_STATUS = {
  enabled: true,
  status: "free",
  interval: null,
  monthlyAmounts: { premium: 1500, ai: 5000 },
  annualAmounts: { premium: 16500, ai: 50000 },
  business: {
    monthlyCentsPerSeat: 3500,
    annualCentsPerSeat: 42000,
    minSeats: 3,
    maxSeats: 1000,
  },
  seats: null,
  aiAvailable: true,
};

test.each([
  { name: "free", width: 1100, tier: "free" },
  { name: "free", width: 390, tier: "free" },
  { name: "business", width: 1100, tier: "business" },
  { name: "business", width: 390, tier: "business" },
])(
  "the desktop plan screen offers no team plan to a $name account at $width px",
  async ({ name, width, tier }) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const previous = window.paseoDesktop;
    window.paseoDesktop = {};
    const held = tier === "business";
    fixture.mode = "dark";
    fixture.textScale = 1;
    fixture.upgrade = {
      connected: true,
      currentTier: tier,
      paidUntil: held ? "2026-12-16T00:00:00.000Z" : null,
      status: held
        ? { ...SELLING_STATUS, status: "active", interval: "month", tier, seats: 5 }
        : SELLING_STATUS,
      managePlan: vi.fn(),
    };
    await i18n.changeLanguage("en");
    await page.viewport(width, width < 600 ? 2400 : 1300);
    const { darkTheme } = await import("@/styles/theme");
    document.body.style.margin = "0";
    document.body.style.background = darkTheme.colors.background;
    container = document.createElement("div");
    container.style.cssText = "padding:20px;max-width:900px;box-sizing:border-box;margin:auto";
    container.style.fontFamily = darkTheme.fontFamily.ui;
    document.body.append(container);
    root = createRoot(container);
    try {
      await act(async () =>
        root.render(
          <>
            {held ? <BillingOverview /> : null}
            <SubscriptionSection onSignIn={fixture.signIn} />
          </>,
        ),
      );
      await page.screenshot({
        element: container,
        path: `../../../../../../../output/remove-business-in-app-20261129/plans-${name}-${width}.png`,
      });
      expect(container.querySelector('[data-testid="account-upgrade-plans"]')).not.toBeNull();
      expect(container.querySelector('[data-testid^="account-upgrade-team"]')).toBeNull();
      for (const offer of ["Buy Business", "Amble Enterprise", "Contact us", "per seat"]) {
        expect(container.textContent).not.toContain(offer);
      }
      if (held) {
        expect(container.textContent).toContain("Amble Business");
        expect(container.textContent).toContain("5 seats");
        expect(container.textContent).toContain("Open billing portal");
        expect(container.textContent).toContain("Cancel subscription");
      } else {
        expect(container.textContent).not.toContain("Business");
      }
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    } finally {
      if (previous === undefined) delete window.paseoDesktop;
      else window.paseoDesktop = previous;
    }
  },
);

test.each([
  { name: "other-computer", width: 1100, hasCustomer: true, store: null },
  { name: "other-computer", width: 390, hasCustomer: true, store: null },
  { name: "app-store", width: 1100, hasCustomer: false, store: "apple" },
  { name: "app-store", width: 390, hasCustomer: false, store: "apple" },
])(
  "the billing overview manages a $name Pro plan at $width px",
  async ({ name, width, hasCustomer, store }) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    fixture.mode = "dark";
    fixture.textScale = 1;
    fixture.upgrade = {
      connected: true,
      currentTier: "ai",
      status: { ...SELLING_STATUS, tier: "ai", hasCustomer, store },
      managePlan: vi.fn(),
    };
    await i18n.changeLanguage("en");
    await page.viewport(width, 700);
    const { darkTheme } = await import("@/styles/theme");
    document.body.style.margin = "0";
    document.body.style.background = darkTheme.colors.background;
    container = document.createElement("div");
    container.style.cssText = "padding:20px;max-width:900px;box-sizing:border-box;margin:auto";
    container.style.fontFamily = darkTheme.fontFamily.ui;
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root.render(<BillingOverview />));
    await page.screenshot({
      element: container,
      path: `../../../../../../../output/remove-business-in-app-20261129/billing-${name}-${width}.png`,
    });
    expect(container.textContent).toContain(
      store ? "Manage in the App Store" : "Open billing portal",
    );
    expect(container.textContent).not.toContain("not billed through a card subscription");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  },
);
