import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { Theme } from "@/styles/theme";
import { i18n } from "@/i18n/i18next";
import { SubscriptionSection } from "./section";

const fixture = vi.hoisted(() => ({ connected: true }));
vi.mock("@getpaseo/highlight", () => ({
  darkHighlightColors: {},
  lightHighlightColors: {},
}));
vi.mock("lucide-react-native", async () => await import("lucide-react"));
vi.mock("@/features/account-billing/account", () => ({
  getAccountBridge: () => undefined,
}));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => window.innerWidth < 600,
}));
vi.mock("./upgrade", async (original) => ({
  ...(await original<typeof import("./upgrade")>()),
  useUpgrade: () => ({
    known: true,
    bridge: {},
    connected: fixture.connected,
    available: true,
    status: { monthlyAmounts: { premium: 1500, ai: 10000 }, aiAvailable: true },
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
  }),
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: darkTheme, rt: {} }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: {
        position: "absolute",
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
      },
      create: (styles: Styles | ((theme: Theme) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function"
                ? styles(darkTheme)[key]
                : styles[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: Theme) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: Theme) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(darkTheme),
          ...uniProps?.(darkTheme),
        });
      },
  };
});
vi.mock("@/components/adaptive-modal-sheet", async () => ({
  AdaptiveTextInput: (await import("@/components/adaptive-text-input"))
    .AdaptiveTextInput,
}));

const NOTE =
  "Subscribe with the account your Amble Host is signed in to. The upgrade updates that host.";
const summary = <span>Free</span>;
let root: Root;
let container: HTMLDivElement;
afterEach(async () => {
  if (root) await act(async () => root.unmount());
  container?.remove();
  vi.unstubAllGlobals();
});

async function renderSection(width: number) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.changeLanguage("en");
  await page.viewport(width, 1800);
  const { darkTheme } = await import("@/styles/theme");
  document.body.style.margin = "0";
  document.body.style.background = darkTheme.colors.background;
  container = document.createElement("div");
  container.style.cssText = `padding:20px;max-width:${width}px;box-sizing:border-box`;
  container.style.color = darkTheme.colors.foreground;
  container.style.fontFamily = darkTheme.fontFamily.ui;
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<SubscriptionSection summary={summary} />));
}

test.each([1100, 390])(
  "signed-in plan page names the host account at %ipx",
  async (width) => {
    fixture.connected = true;
    await renderSection(width);
    const note = container.querySelector(
      '[data-testid="account-host-account-note"]',
    );
    const phase = note === null ? "before" : "after";
    await page.screenshot({
      element: container,
      path: `../../../../../../../output/v019-release/purchase-note/desktop-${width}-${phase}.png`,
    });
    expect(note?.textContent).toBe(NOTE);
    // The plan cards are still there; the note only sits above them.
    expect(
      container.querySelector('[data-testid="account-upgrade-plans"]'),
    ).not.toBeNull();
    // The note is the page's only host-account message: no phone-versus-host comparison.
    expect(
      container.querySelector('[data-testid="host-subscription-notice"]'),
    ).toBeNull();
    expect(container.textContent).not.toMatch(/different account/i);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  },
);

test("the note comes before the plan cards", async () => {
  fixture.connected = true;
  await renderSection(1100);
  const note = container.querySelector(
    '[data-testid="account-host-account-note"]',
  )!;
  const plans = container.querySelector(
    '[data-testid="account-upgrade-plans"]',
  )!;
  expect(
    note.compareDocumentPosition(plans) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});

test("signed-out plan page shows the sign-in reason instead of the note", async () => {
  fixture.connected = false;
  await renderSection(390);
  expect(
    container.querySelector('[data-testid="account-host-account-note"]'),
  ).toBeNull();
  expect(container.textContent).not.toContain(
    "Subscribe with the account your Amble Host",
  );
  expect(
    container.querySelector('[data-testid="account-upgrade-sign-in-reason"]'),
  ).not.toBeNull();
});

test.each([
  "ar",
  "de",
  "es",
  "fr",
  "id",
  "it",
  "ja",
  "ko",
  "pl",
  "pt-BR",
  "ru",
  "tr",
  "uk",
  "zh-CN",
  "zh-TW",
])("the note is translated in %s", async (language) => {
  fixture.connected = true;
  await i18n.loadLanguages(language);
  await i18n.changeLanguage(language);
  try {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root.render(<SubscriptionSection />));
    const text = container.querySelector(
      '[data-testid="account-host-account-note"]',
    )?.textContent;
    expect(text).toBeTruthy();
    expect(text).not.toBe(NOTE);
  } finally {
    await i18n.changeLanguage("en");
  }
});
