/** @vitest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { fireEvent } from "@testing-library/react";
import { JSDOM } from "jsdom";
import { beforeEach, expect, test, vi } from "vitest";
import { i18n } from "@/i18n/i18next";

void i18n;

// Account/host notice composition has its own tests; these exercise plan controls.
vi.mock("./host-subscription-notice", () => ({
  HostSubscriptionNotice: () => null,
  AccountHostSubscriptionNotices: () => null,
}));
// Neither team plan is offered in the app; tests flip `state.desktop` to cover both hosts.
vi.mock("@/desktop/host", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desktop/host")>()),
  isElectronRuntime: () => state.desktop,
}));
// BillingOverview composes the settings cards; the plan cards use only the section heading.
vi.mock("@/components/settings", () => ({
  SettingsSection: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
  SettingsCard: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SettingsRow: ({
    children,
    label,
    hint,
    testID,
  }: {
    children?: React.ReactNode;
    label: string;
    hint?: string;
    testID?: string;
  }) => (
    <div data-testid={testID}>
      <span>{label}</span>
      <span>{hint}</span>
      {children}
    </div>
  ),
}));
vi.mock("@/components/ui/status-badge", () => ({
  StatusBadge: ({ label }: { label: string }) => React.createElement("span", null, label),
}));

const { state, theme } = vi.hoisted(() => ({
  state: {
    phase: "signed-out" as "signed-out" | "connected",
    billing: null as
      | null
      | ((input: {
          action: string;
          interval?: string;
          tier?: string;
          code?: string;
        }) => Promise<unknown>),
    compact: false,
    storeEdition: false,
    desktop: false,
  },
  theme: {
    spacing: { 2: 8, 3: 12, 4: 16 },
    fontSize: { sm: 12, base: 14, lg: 16, xl: 18, "2xl": 20, "3xl": 22, "4xl": 26 },
    fontWeight: { normal: "normal", medium: "500", semibold: "600" },
    borderRadius: { lg: 8, full: 9999 },
    borderWidth: { 1: 1 },
    iconSize: { sm: 14, md: 16 },
    opacity: { 50: 0.5 },
    colors: {
      foreground: "#111111",
      foregroundMuted: "#666666",
      border: "#dddddd",
      borderAccent: "#bbbbbb",
      accent: "var(--colors-accent)",
      accentTint: "var(--colors-accentTint)",
      surface1: "#fafafa",
      surface2: "#f0f0f0",
      surface3: "#eeeeee",
      palette: { red: { 300: "#f00000" } },
    },
  },
}));

vi.mock("react-native", () => {
  const flatten = (style: unknown): Record<string, unknown> => {
    if (Array.isArray(style)) return Object.assign({}, ...style.map(flatten));
    if (style && typeof style === "object") return style as Record<string, unknown>;
    return {};
  };
  return {
    Platform: { OS: "web" },
    View: ({
      children,
      style,
      testID,
    }: {
      children?: React.ReactNode;
      style?: unknown;
      testID?: string;
    }) => {
      const resolved = flatten(style);
      return React.createElement(
        "div",
        {
          "data-testid": testID,
          "data-flex-direction":
            typeof resolved.flexDirection === "string" ? resolved.flexDirection : undefined,
          "data-background-color":
            typeof resolved.backgroundColor === "string" ? resolved.backgroundColor : undefined,
        },
        children,
      );
    },
    Text: ({ children, testID }: { children?: React.ReactNode; testID?: string }) =>
      React.createElement("span", { "data-testid": testID }, children),
    // RetainedPanel (imported through useUpgrade) reads StyleSheet at module scope.
    StyleSheet: {
      create: (styles: unknown) => styles,
      compose: (...styles: unknown[]) => Object.assign({}, ...styles),
    },
  };
});

vi.mock("react-native-unistyles", () => ({
  StyleSheet: {
    create: (factory: unknown) =>
      typeof factory === "function" ? (factory as (value: unknown) => unknown)(theme) : factory,
  },
  withUnistyles:
    (Component: React.ComponentType<Record<string, unknown>>) =>
    (props: Record<string, unknown>) => {
      const { uniProps, ...rest } = props;
      const mapped =
        typeof uniProps === "function"
          ? (uniProps as (value: unknown) => Record<string, unknown>)(theme)
          : ((uniProps as Record<string, unknown> | undefined) ?? {});
      return React.createElement(Component, { ...rest, ...mapped });
    },
}));

vi.mock("lucide-react-native", () => ({
  Check: ({ color, size }: { color?: string; size?: number }) =>
    React.createElement("span", { "data-icon": "check", "data-color": color, "data-size": size }),
  Minus: ({ color, size }: { color?: string; size?: number }) =>
    React.createElement("span", { "data-icon": "minus", "data-color": color, "data-size": size }),
}));

vi.mock("@/constants/layout", () => ({
  isCompactBreakpoint: (breakpoint?: string) => breakpoint === "xs" || breakpoint === "sm",
  useIsCompactFormFactor: () => state.compact,
}));
vi.mock("@/components/settings/headings/settings-section", () => ({
  SettingsSection: ({ children, title }: { children: React.ReactNode; title?: string }) => (
    <section>
      {title ? <h2>{title}</h2> : null}
      {children}
    </section>
  ),
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    disabled,
    onPress,
    testID,
  }: {
    children: React.ReactNode;
    disabled?: boolean;
    onPress?(): void;
    testID?: string;
  }) => (
    <button type="button" disabled={disabled} onClick={onPress} data-testid={testID}>
      {children}
    </button>
  ),
}));
vi.mock("@/features/account-billing/account", () => ({
  getAccountBridge: () => ({
    request: async () => ({
      phase: state.phase,
      userId: state.phase === "connected" ? "fixture-user" : null,
    }),
    billing: state.billing ?? undefined,
  }),
}));
const openExternal = vi.hoisted(() => vi.fn());
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: openExternal }));
const copyCode = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/utils/copy-to-clipboard", () => ({ copyToClipboard: copyCode }));
vi.mock("@/components/ui/form-field", () => ({
  Field: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  FormTextInput: React.forwardRef(function MockFormTextInput(
    {
      onChangeText,
      placeholder,
      editable,
      testID,
      initialValue,
    }: {
      onChangeText?(next: string): void;
      placeholder?: string;
      editable?: boolean;
      testID?: string;
      initialValue?: string;
    },
    ref: React.ForwardedRef<{ reset(): void }>,
  ) {
    const [value, setValue] = React.useState(initialValue ?? "");
    React.useImperativeHandle(ref, () => ({ reset: () => setValue("") }), []);
    const change = React.useCallback(
      (event: React.ChangeEvent<HTMLInputElement>) => {
        setValue(event.target.value);
        onChangeText?.(event.target.value);
      },
      [onChangeText],
    );
    return (
      <input
        data-testid={testID}
        value={value}
        placeholder={placeholder}
        disabled={editable === false}
        onChange={change}
      />
    );
  }),
}));

import { BillingOverview } from "./billing-overview";
import { RECOMMENDED_TIER, UPGRADE_PLANS } from "./plans";
import { SubscriptionSection } from "./section";

beforeEach(() => {
  state.phase = "signed-out";
  state.billing = null;
  state.compact = false;
  state.storeEdition = false;
  state.desktop = false;
  openExternal.mockClear();
});

const FREE_STATUS = {
  enabled: true,
  status: "free",
  interval: null,
  aiAvailable: true,
  aiTier: false,
  code: null,
};

const PAID_STATUS = {
  enabled: true,
  status: "active",
  interval: "month",
  tier: "ai",
  monthlyAmounts: { premium: 1500, ai: 5000 },
  aiAvailable: true,
  aiTier: true,
  paidUntil: "2026-10-16T00:00:00.000Z",
  cancelAtPeriodEnd: false,
  code: null,
};

async function render(
  props: { onSignIn?: () => void; summary?: React.ReactNode } = {},
  Surface: React.ComponentType<typeof props> = SubscriptionSection,
) {
  vi.stubGlobal("React", React);
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  if (state.storeEdition)
    Object.assign(dom.window, { paseoDesktop: { distribution: "mac-app-store-host" } });
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  await act(async () => root.render(<Surface {...props} />));
  await act(async () => undefined);
  return {
    container,
    async close() {
      await act(async () => root.unmount());
      dom.window.close();
      vi.unstubAllGlobals();
    },
  };
}

function buttons(container: HTMLElement) {
  return [...container.querySelectorAll("button")];
}

/** React's value tracker ignores a plain assignment; fireEvent manages it. */
function typeInto(input: HTMLInputElement, value: string) {
  fireEvent.change(input, { target: { value } });
}

function upgradeButtons(container: HTMLElement) {
  return buttons(container).filter((button) => button.textContent?.startsWith("Upgrade to"));
}

test("store membership retains the account summary without checkout, referral or Stripe portal actions", async () => {
  state.storeEdition = true;
  state.phase = "connected";
  const billing = vi.fn(async (_input: { action: string }) => PAID_STATUS);
  state.billing = billing;
  const view = await render({ summary: <span data-testid="plan-summary">Amble Pro</span> });
  try {
    expect(view.container.textContent).toContain("Membership");
    expect(view.container.textContent).toContain("Amble Pro");
    expect(view.container.textContent).toContain("Purchases are unavailable in this edition.");
    expect(upgradeButtons(view.container)).toHaveLength(0);
    expect(view.container.textContent).not.toContain("Referral");
    expect(view.container.textContent).not.toContain("Cancel subscription");
    expect(billing.mock.calls.every(([input]) => input.action === "status")).toBe(true);
    expect(openExternal).not.toHaveBeenCalled();
  } finally {
    await view.close();
  }
});

test("the account plan summary renders under the Upgrade heading, before the plans", async () => {
  state.billing = async () => FREE_STATUS;
  const view = await render({ summary: <span data-testid="plan-summary">Free</span> });
  try {
    const section = view.container.querySelector("section")!;
    const summary = section.querySelector('[data-testid="plan-summary"]')!;
    const plans = section.querySelector('[data-testid="account-upgrade-plans"]')!;
    expect(summary).not.toBeNull();
    // DOCUMENT_POSITION_FOLLOWING (4): the plans come after the summary.
    expect(summary.compareDocumentPosition(plans) & 4).toBe(4);
  } finally {
    await view.close();
  }
});

test("upgrades are visible but disabled while signed out, with the account reason and a sign-in route", async () => {
  const calls: Array<{ action: string; interval?: string; tier?: string }> = [];
  state.billing = async (input) => {
    calls.push(input);
    return FREE_STATUS;
  };
  const onSignIn = vi.fn();
  const view = await render({ onSignIn });
  try {
    const text = view.container.textContent ?? "";
    expect(text).toContain("Amble Premium");
    expect(text).toContain("Amble Pro");
    expect(text).toContain("membership attaches to an account");
    const disabled = upgradeButtons(view.container);
    expect(disabled).toHaveLength(2);
    for (const button of disabled) {
      expect(button.disabled).toBe(true);
      await act(async () => button.click());
    }
    expect(calls.filter((call) => call.action === "checkout")).toHaveLength(0);
    const signIn = buttons(view.container).find((button) => button.textContent === "Sign in")!;
    expect(signIn).toBeTruthy();
    expect(signIn.disabled).toBe(false);
    await act(async () => signIn.click());
    expect(onSignIn).toHaveBeenCalledTimes(1);
  } finally {
    await view.close();
  }
});

test("a signed-in user sees both paid tiers with the implemented differences", async () => {
  state.phase = "connected";
  state.billing = async () => FREE_STATUS;
  const view = await render();
  try {
    const text = view.container.textContent ?? "";
    expect(text).toContain("Amble Premium");
    expect(text).toContain("Amble Pro");
    expect(text).not.toContain("host computers");
    expect(text).toContain("A cloud computer: 100 running hours and 10 GiB of storage");
    expect(text).toContain("Upgrade to Amble Premium");
    expect(text).toContain("Upgrade to Amble Pro");
    expect(text).not.toContain("Your current plan");
  } finally {
    await view.close();
  }
});

test("the plan cards sit side by side on wide layouts and stack on compact layouts", async () => {
  state.phase = "connected";
  state.billing = async () => FREE_STATUS;
  const wide = await render();
  try {
    expect(
      wide.container
        .querySelector('[data-testid="account-upgrade-plans"]')
        ?.getAttribute("data-flex-direction"),
    ).toBe("row");
  } finally {
    await wide.close();
  }
  state.compact = true;
  const compact = await render();
  try {
    expect(
      compact.container
        .querySelector('[data-testid="account-upgrade-plans"]')
        ?.getAttribute("data-flex-direction"),
    ).toBe("column");
  } finally {
    await compact.close();
  }
});

test("each card shows its name, headline, short list with icons and one recommended badge", async () => {
  state.phase = "connected";
  state.billing = async () => FREE_STATUS;
  const view = await render();
  try {
    const text = view.container.textContent ?? "";
    expect(text).toContain("Work from anywhere");
    expect(text).toContain("Adds a cloud computer");
    expect(text).toContain("Everything in Amble Premium, plus:");
    expect(text.match(/Recommended/g)).toHaveLength(1);
    expect(view.container.querySelector('[data-testid="account-upgrade-plan-ai"]')).not.toBeNull();

    const icons = [...view.container.querySelectorAll("[data-icon]")];
    expect(icons).toHaveLength(UPGRADE_PLANS.reduce((n, plan) => n + plan.highlights.length, 0));
    expect(new Set(icons.map((icon) => icon.getAttribute("data-size"))).size).toBe(1);
    expect(new Set(icons.map((icon) => icon.getAttribute("data-color"))).size).toBe(1);
  } finally {
    await view.close();
  }
});

test("the full limits stay reachable on demand", async () => {
  state.phase = "connected";
  state.billing = async () => FREE_STATUS;
  const view = await render();
  try {
    const limits = () => view.container.querySelector('[data-testid="plan-limits"]');
    expect(limits()).toBeNull();
    const toggle = buttons(view.container).find((b) => b.textContent === "See all limits")!;
    await act(async () => {
      fireEvent.click(toggle);
    });
    for (const line of [
      "25 devices connected to each computer at once",
      "100 saved device pairings per computer",
      "100 GB of app relay data a month per account",
    ]) {
      expect(limits()?.textContent).toContain(line);
    }
    // Voice runs on the person's own computer and has no daily allowance to quote.
    expect(limits()?.textContent).not.toContain("speaking your messages");
  } finally {
    await view.close();
  }
});

test("the Recommended badge marks only the intended tier", async () => {
  state.phase = "connected";
  state.billing = async () => FREE_STATUS;
  const view = await render();
  try {
    const recommended = UPGRADE_PLANS.filter((plan) => plan.recommended);
    expect(recommended).toHaveLength(1);
    // The recommendation is Amble Premium, so the AI card must not be badged.
    expect(RECOMMENDED_TIER).toBe("premium");
    expect(recommended[0]!.tier).toBe("premium");
    const premiumCard = view.container.querySelector(
      '[data-testid="account-upgrade-plan-premium"]',
    )!;
    const aiCard = view.container.querySelector('[data-testid="account-upgrade-plan-ai"]')!;
    expect((premiumCard.textContent?.match(/Recommended/g) ?? []).length).toBe(1);
    expect((aiCard.textContent?.match(/Recommended/g) ?? []).length).toBe(0);
    for (const plan of UPGRADE_PLANS) {
      const card = view.container.querySelector(
        `[data-testid="account-upgrade-plan-${plan.tier}"]`,
      )!;
      const count = (card.textContent?.match(/Recommended/g) ?? []).length;
      expect(count).toBe(plan.recommended ? 1 : 0);
    }
  } finally {
    await view.close();
  }
});

test("the recommended card's accent tint survives the web CSS-variable theme", async () => {
  state.phase = "connected";
  state.billing = async () => FREE_STATUS;
  const view = await render();
  try {
    const recommended = view.container.querySelector(
      '[data-testid="account-upgrade-plan-premium"]',
    )!;
    expect(recommended.getAttribute("data-background-color")).toBe("var(--colors-accentTint)");
  } finally {
    await view.close();
  }
});

test("the price renders as the big amount with the interval kept beside it", async () => {
  state.phase = "connected";
  state.billing = async () => ({
    ...FREE_STATUS,
    monthlyAmounts: { premium: 1500, ai: 5000 },
  });
  const view = await render();
  try {
    const premiumPrice = view.container.querySelector(
      '[data-testid="account-upgrade-plan-premium-price"]',
    )!;
    expect(premiumPrice.textContent).toBe("$15 / month");
    // The interval is its own element, so the card can render the amount large
    // and the "/ month" suffix small without splitting a hand-typed string.
    expect(premiumPrice.querySelector("span")?.textContent).toBe(" / month");
  } finally {
    await view.close();
  }
});

test("each card shows its own real monthly price and never invents one", async () => {
  state.phase = "connected";
  state.billing = async () => ({
    ...FREE_STATUS,
    monthlyAmounts: { premium: 1500, ai: 5000 },
  });
  const priced = await render();
  try {
    const ai = priced.container.querySelector('[data-testid="account-upgrade-plan-ai"]')!;
    const premium = priced.container.querySelector('[data-testid="account-upgrade-plan-premium"]')!;
    expect(premium.textContent).toContain("$15 / month");
    expect(ai.textContent).toContain("From $50 / month");
  } finally {
    await priced.close();
  }

  state.billing = async () => FREE_STATUS;
  const unpriced = await render();
  try {
    const text =
      unpriced.container.querySelector('[data-testid="account-upgrade-plans"]')?.textContent ?? "";
    expect(text).not.toContain("$");
    expect(text).toContain("Upgrade to Amble Pro");
  } finally {
    await unpriced.close();
  }
});

test("the current tier is marked and not offered as its own upgrade", async () => {
  state.phase = "connected";
  state.billing = async () => ({
    enabled: true,
    status: "active",
    interval: "month",
    aiAvailable: true,
    aiTier: true,
    code: null,
  });
  const view = await render();
  try {
    const text = view.container.textContent ?? "";
    expect(text).toContain("Your current plan");
    expect(text).toContain("Included");
    expect(text.match(/Your current plan/g)).toHaveLength(1);
    const currentButton = buttons(view.container).find(
      (b) => b.textContent === "Your current plan",
    )!;
    expect(currentButton.disabled).toBe(true);
    expect(buttons(view.container).some((b) => b.textContent === "Upgrade to Amble Pro")).toBe(
      false,
    );
    expect(buttons(view.container).some((b) => b.textContent === "Upgrade to Amble Premium")).toBe(
      true,
    );
  } finally {
    await view.close();
  }
});

test("an upgrade starts monthly checkout through the billing bridge", async () => {
  state.phase = "connected";
  const calls: Array<{ action: string; interval?: string; tier?: string }> = [];
  state.billing = async (input) => {
    calls.push(input);
    if (input.action === "checkout") return { enabled: true, status: "free", code: null };
    return FREE_STATUS;
  };
  const view = await render();
  try {
    const button = buttons(view.container).find((b) => b.textContent === "Upgrade to Amble Pro")!;
    expect(button.disabled).toBe(false);
    await act(async () => button.click());
    expect(calls).toContainEqual({ action: "checkout", interval: "month", tier: "ai" });
  } finally {
    await view.close();
  }
});

test("a checkout that cannot start shows an honest inline error, not just a dead button", async () => {
  state.phase = "connected";
  state.billing = async (input) =>
    input.action === "checkout" ? { code: "BILLING_SETUP_REQUIRED" } : FREE_STATUS;
  const view = await render();
  try {
    await act(async () => {
      buttons(view.container)
        .find((b) => b.textContent === "Upgrade to Amble Pro")!
        .click();
    });
    expect(view.container.textContent).toContain("price is not set up correctly");
  } finally {
    await view.close();
  }
});

test("a downgrade refusal renders the server-authored period-end date", async () => {
  state.phase = "connected";
  const detail =
    "Your ai plan is still active. You can switch to premium on or after 2026-10-16T00:00:00.000Z.";
  state.billing = async (input) =>
    input.action === "checkout"
      ? { code: "BILLING_DOWNGRADE_NOT_ALLOWED", message: detail }
      : FREE_STATUS;
  const view = await render();
  try {
    await act(async () => {
      buttons(view.container)
        .find((b) => b.textContent === "Upgrade to Amble Premium")!
        .click();
    });
    expect(view.container.textContent).toContain(detail);
  } finally {
    await view.close();
  }
});

test("a repeat-purchase refusal without a server message falls back to the typed copy", async () => {
  state.phase = "connected";
  state.billing = async (input) =>
    input.action === "checkout" ? { code: "BILLING_ALREADY_SUBSCRIBED" } : FREE_STATUS;
  const view = await render();
  try {
    await act(async () => {
      buttons(view.container)
        .find((b) => b.textContent === "Upgrade to Amble Pro")!
        .click();
    });
    expect(view.container.textContent).toContain(
      "You already have an active subscription for this plan",
    );
  } finally {
    await view.close();
  }
});

test("an existing code ignores a server message and keeps its typed copy", async () => {
  state.phase = "connected";
  state.billing = async (input) =>
    input.action === "checkout" ? { code: "BILLING_BUSY", message: "server text" } : FREE_STATUS;
  const view = await render();
  try {
    await act(async () => {
      buttons(view.container)
        .find((b) => b.textContent === "Upgrade to Amble Pro")!
        .click();
    });
    expect(view.container.textContent).toContain("Billing is already processing a change");
    expect(view.container.textContent).not.toContain("server text");
  } finally {
    await view.close();
  }
});

test("an unknown billing code degrades without rendering the raw code or message", async () => {
  state.phase = "connected";
  state.billing = async (input) =>
    input.action === "checkout"
      ? { code: "RAW_STRIPE_ERROR", message: "provider leak" }
      : FREE_STATUS;
  const view = await render();
  try {
    await act(async () => {
      buttons(view.container)
        .find((b) => b.textContent === "Upgrade to Amble Pro")!
        .click();
    });
    expect(view.container.textContent).not.toContain("RAW_STRIPE_ERROR");
    expect(view.container.textContent).not.toContain("provider leak");
  } finally {
    await view.close();
  }
});

test("the web subscription surface links the first-party privacy policy", async () => {
  state.phase = "connected";
  state.billing = async () => FREE_STATUS;
  const view = await render();
  try {
    const link = buttons(view.container).find((b) => b.textContent === "Privacy policy");
    expect(link).toBeTruthy();
    await act(async () => link!.click());
    expect(openExternal).toHaveBeenCalledWith("https://www.amblecode.com/privacy.html");
  } finally {
    await view.close();
  }
});

test("a platform without a billing bridge explains why checkout cannot start", async () => {
  state.phase = "connected";
  state.billing = null;
  const view = await render();
  try {
    const text = view.container.textContent ?? "";
    expect(text).toContain("Amble Premium");
    expect(text).toContain("Upgrades are unavailable on this platform");
    for (const button of buttons(view.container)) {
      // Reading the policy or the limits starts no checkout.
      if (["Privacy policy", "See all limits"].includes(button.textContent ?? "")) continue;
      expect(button.disabled).toBe(true);
    }
  } finally {
    await view.close();
  }
});

test("no rendered plan copy states the internal AI allowance", async () => {
  state.phase = "connected";
  state.billing = async () => ({
    enabled: true,
    status: "active",
    interval: "month",
    aiAvailable: true,
    aiTier: true,
    code: null,
  });
  const view = await render();
  try {
    const text = view.container.textContent ?? "";
    expect(text).not.toContain("$50");
    expect(text).not.toContain("usage cap");
    expect(text).not.toMatch(/\b50\b/);
  } finally {
    await view.close();
  }
});

test("cancellation is offered only to a signed-in user with a paid plan", async () => {
  state.billing = async () => FREE_STATUS;
  const signedOut = await render();
  try {
    expect(signedOut.container.textContent).not.toContain("Cancel subscription");
    expect(
      signedOut.container.querySelector('[data-testid="account-subscription-cancel"]'),
    ).toBeNull();
  } finally {
    await signedOut.close();
  }

  state.phase = "connected";
  const freePlan = await render();
  try {
    expect(freePlan.container.textContent).not.toContain("Cancel subscription");
  } finally {
    await freePlan.close();
  }

  state.billing = async () => PAID_STATUS;
  const paid = await render();
  try {
    expect(
      buttons(paid.container).some((button) => button.textContent === "Cancel subscription"),
    ).toBe(true);
  } finally {
    await paid.close();
  }
});

test("confirming cancellation explains period-end, no refund and support, then opens the billing portal", async () => {
  state.phase = "connected";
  const calls: Array<{ action: string }> = [];
  state.billing = async (input) => {
    calls.push(input);
    return PAID_STATUS;
  };
  const view = await render();
  try {
    const cancel = buttons(view.container).find((b) => b.textContent === "Cancel subscription")!;
    await act(async () => cancel.click());
    const text = view.container.textContent ?? "";
    expect(text).toContain("access until then");
    expect(text).toContain("does not refund");
    expect(text).toContain("support@lyrestudio.net");
    const confirm = buttons(view.container).find((b) => b.textContent === "Confirm cancellation")!;
    await act(async () => confirm.click());
    expect(calls.filter((call) => call.action === "portal")).toHaveLength(1);
    expect(calls.some((call) => call.action === "checkout")).toBe(false);
  } finally {
    await view.close();
  }
});

test("an existing period-end cancellation shows the end date and hides the cancel action", async () => {
  state.phase = "connected";
  state.billing = async () => ({ ...PAID_STATUS, cancelAtPeriodEnd: true });
  const view = await render();
  try {
    const text = view.container.textContent ?? "";
    expect(text).toContain("Cancels on 16 Oct 2026; access until then.");
    expect(text).toContain("support@lyrestudio.net");
    expect(buttons(view.container).some((b) => b.textContent === "Cancel subscription")).toBe(
      false,
    );
    expect(
      view.container.querySelector('[data-testid="account-subscription-cancelling"]'),
    ).not.toBeNull();
  } finally {
    await view.close();
  }
});

const PREMIUM_STATUS = {
  enabled: true,
  status: "active",
  interval: "month",
  tier: "premium",
  monthlyAmounts: { premium: 1500, ai: 5000 },
  aiAvailable: true,
  aiTier: false,
  paidUntil: "2026-10-16T00:00:00.000Z",
  cancelAtPeriodEnd: false,
  upgrade: {
    fromTier: "premium",
    toTier: "ai",
    priceCents: 5000,
    creditCents: 1250,
    amountDueCents: 3750,
    leftoverCents: 0,
    remainingDays: 25,
    periodDays: 30,
    leftoverPolicy: "forfeited",
  },
  code: null,
};

test("a Pro account sees the unused-time credit before confirming, then confirms the upgrade", async () => {
  state.phase = "connected";
  const calls: Array<{ action: string; interval?: string; tier?: string }> = [];
  state.billing = async (input) => {
    calls.push(input);
    return PREMIUM_STATUS;
  };
  const view = await render();
  try {
    const credit = view.container.querySelector('[data-testid="account-upgrade-plan-ai-credit"]');
    expect(credit?.textContent).toBe(
      "Upgrade to Amble Pro: $50 − $12.50 unused Premium = $37.50 due",
    );
    const button = buttons(view.container).find((b) => b.textContent === "Upgrade to Amble Pro")!;
    expect(button.disabled).toBe(false);
    await act(async () => button.click());
    expect(calls).toContainEqual({ action: "upgrade", tier: "ai" });
    expect(calls.some((call) => call.action === "checkout")).toBe(false);
  } finally {
    await view.close();
  }
});

test("a downgrade is shown but not offered while the paid period is active", async () => {
  state.phase = "connected";
  state.billing = async () => ({ ...PREMIUM_STATUS, tier: "ai", upgrade: null });
  const view = await render();
  try {
    const button = buttons(view.container).find(
      (b) => b.textContent === "Upgrade to Amble Premium",
    )!;
    expect(button.disabled).toBe(true);
    expect(
      view.container.querySelector('[data-testid="account-upgrade-plan-premium-downgrade"]'),
    ).not.toBeNull();
  } finally {
    await view.close();
  }
});

test("a leftover upgrade credit is reported as forfeited before confirming", async () => {
  state.phase = "connected";
  state.billing = async () => ({
    ...PREMIUM_STATUS,
    upgrade: {
      ...PREMIUM_STATUS.upgrade,
      creditCents: 5000,
      amountDueCents: 0,
      leftoverCents: 3750,
    },
  });
  const view = await render();
  try {
    const credit = view.container.querySelector('[data-testid="account-upgrade-plan-ai-credit"]');
    expect(credit?.textContent).toContain("$50 − $50 unused Premium = $0 due");
    expect(credit?.textContent).toContain("$37.50 leftover credit is forfeited");
  } finally {
    await view.close();
  }
});

// A licence (mobile purchase or out-of-band grant) carries a verified `tier` but
// no Stripe subscription lifecycle, so the server reports `status: "free"`.
const LICENCE_ONLY_AI = {
  enabled: true,
  status: "free",
  interval: "month",
  tier: "ai",
  monthlyAmounts: { premium: 1500, ai: 5000 },
  aiAvailable: true,
  aiTier: true,
  paidUntil: "2026-10-17T00:00:00.000Z",
  cancelAtPeriodEnd: false,
  code: null,
};

test("a licence-only AI account is current, grays both plans and offers no Stripe cancellation", async () => {
  state.phase = "connected";
  state.billing = async () => LICENCE_ONLY_AI;
  const view = await render();
  try {
    const text = view.container.textContent ?? "";
    expect(text).toContain("Your current plan");
    expect(text).toContain("Included");
    const proButton = buttons(view.container).find(
      (b) => b.textContent === "Upgrade to Amble Premium",
    )!;
    expect(proButton.disabled).toBe(true);
    expect(buttons(view.container).some((b) => b.textContent === "Upgrade to Amble Pro")).toBe(
      false,
    );
    // No Stripe subscription backs the licence, so cancelling is not offered.
    expect(buttons(view.container).some((b) => b.textContent === "Cancel subscription")).toBe(
      false,
    );
  } finally {
    await view.close();
  }
});

test("an active plan shows its renewal date", async () => {
  state.phase = "connected";
  state.billing = async () => PAID_STATUS;
  const view = await render();
  try {
    expect(view.container.querySelector('[data-testid="account-upgrade-term"]')?.textContent).toBe(
      "Renews on 16 Oct 2026.",
    );
  } finally {
    await view.close();
  }
});

// Count-only referral progress: the referrer never sees which accounts redeemed.
const REFERRAL = {
  code: "LYRE-7K2M9Q",
  amountCents: 500,
  friendsRedeemed: 2,
  friendsPaid: 1,
  creditGrantedCents: 0,
  creditPendingCents: 500,
  myRedemption: null,
};

test("the referral panel shows the code, the copy action and count-only progress", async () => {
  state.phase = "connected";
  state.billing = async (input) =>
    input.action === "referral" ? { ...FREE_STATUS, referral: REFERRAL } : FREE_STATUS;
  copyCode.mockClear();
  const view = await render();
  try {
    expect(view.container.querySelector('[data-testid="account-referral-code"]')?.textContent).toBe(
      "LYRE-7K2M9Q",
    );
    const progress =
      view.container.querySelector('[data-testid="account-referral-progress"]')?.textContent ?? "";
    expect(progress).toContain("A friend's first payment cleared.");
    const copy = buttons(view.container).find((button) => button.textContent === "Copy code")!;
    await act(async () => copy.click());
    expect(copyCode).toHaveBeenCalledWith("LYRE-7K2M9Q");
    expect(buttons(view.container).some((button) => button.textContent === "Copied")).toBe(true);
  } finally {
    await view.close();
  }
});

test("redeeming a code sends it once and clears the input after the server accepts", async () => {
  state.phase = "connected";
  const calls: Array<{ action: string; code?: string }> = [];
  state.billing = async (input) => {
    calls.push(input);
    if (input.action === "redeem")
      return {
        ...FREE_STATUS,
        referral: { ...REFERRAL, myRedemption: { status: "redeemed", amountCents: 500 } },
      };
    if (input.action === "referral") return { ...FREE_STATUS, referral: REFERRAL };
    return FREE_STATUS;
  };
  const view = await render();
  try {
    const input = view.container.querySelector<HTMLInputElement>(
      '[data-testid="account-referral-redeem-input"]',
    )!;
    const apply = buttons(view.container).find((button) => button.textContent === "Apply code")!;
    expect(apply.disabled).toBe(true);
    await act(async () => typeInto(input, "amble-7k2m9q"));
    expect(apply.disabled).toBe(false);
    await act(async () => apply.click());
    expect(calls.filter((call) => call.action === "redeem")).toEqual([
      { action: "redeem", code: "amble-7k2m9q" },
    ]);
    expect(input.value).toBe("");
    expect(view.container.textContent).toContain(
      "Your $5 referral discount applies at your next checkout.",
    );
  } finally {
    await view.close();
  }
});

test("a refused code keeps the input and shows the typed refusal", async () => {
  state.phase = "connected";
  state.billing = async (input) => {
    if (input.action === "redeem") return { ...FREE_STATUS, code: "REFERRAL_ALREADY_REDEEMED" };
    if (input.action === "referral") return { ...FREE_STATUS, referral: REFERRAL };
    return FREE_STATUS;
  };
  const view = await render();
  try {
    const input = view.container.querySelector<HTMLInputElement>(
      '[data-testid="account-referral-redeem-input"]',
    )!;
    await act(async () => typeInto(input, "LYRE-AAAAAA"));
    const apply = buttons(view.container).find((button) => button.textContent === "Apply code")!;
    await act(async () => apply.click());
    expect(input.value).toBe("LYRE-AAAAAA");
    expect(view.container.textContent).toContain(
      "You have already redeemed a referral code. One code applies per account.",
    );
  } finally {
    await view.close();
  }
});

test("a referral reply without progress shows one honest unavailable state", async () => {
  state.phase = "connected";
  state.billing = async () => FREE_STATUS;
  const view = await render();
  try {
    expect(
      view.container.querySelector('[data-testid="account-referral-unavailable"]')?.textContent,
    ).toBe("Referral details could not be loaded. Reopen this page to try again.");
  } finally {
    await view.close();
  }
});

const BUSINESS_OFFER = {
  monthlyCentsPerSeat: 3500,
  annualCentsPerSeat: 42000,
  minSeats: 3,
  maxSeats: 1000,
};
const YEARLY_STATUS = {
  ...FREE_STATUS,
  monthlyAmounts: { premium: 1500, ai: 5000 },
  annualAmounts: { premium: 16500, ai: 50000 },
  business: BUSINESS_OFFER,
};
const TIERED_REFERRAL = {
  code: "LYRE-ABCDEF",
  amountCents: 500,
  amountCentsByTier: { premium: 500, ai: 1000, business: null },
  friendsRedeemed: 0,
  friendsPaid: 0,
  creditGrantedCents: 0,
  creditPendingCents: 0,
  myRedemption: null,
};

function pick(container: HTMLElement, id: string): HTMLElement {
  return container.querySelector(`[data-testid="${id}"]`) as HTMLElement;
}

test("the Yearly toggle shows annual prices and checkout sends interval year", async () => {
  state.phase = "connected";
  const calls: Array<Record<string, unknown>> = [];
  state.billing = async (input) => {
    calls.push(input);
    return input.action === "checkout"
      ? { enabled: true, status: "free", code: null }
      : YEARLY_STATUS;
  };
  const view = await render();
  try {
    await act(async () => pick(view.container, "account-upgrade-term-year").click());
    expect(pick(view.container, "account-upgrade-plan-premium").textContent).toContain(
      "$165 / year",
    );
    expect(pick(view.container, "account-upgrade-plan-premium").textContent).toContain(
      "About $13.75 / month",
    );
    expect(pick(view.container, "account-upgrade-plan-ai-price").textContent).toBe(
      "From $500 / year",
    );
    const button = buttons(view.container).find(
      (b) => b.textContent === "Upgrade to Amble Premium",
    )!;
    await act(async () => button.click());
    expect(calls).toContainEqual({ action: "checkout", interval: "year", tier: "premium" });
  } finally {
    await view.close();
  }
});

test("the term toggle is hidden when no annual price is reported", async () => {
  state.phase = "connected";
  state.billing = async () => ({ ...FREE_STATUS, annualAmounts: { premium: null, ai: null } });
  const view = await render();
  try {
    expect(pick(view.container, "account-upgrade-term-toggle")).toBeNull();
  } finally {
    await view.close();
  }
});

/** Words that would offer Amble Business or Amble Enterprise inside the app. */
const TEAM_OFFER_COPY = /Business|Enterprise|per seat|seats|Contact us|desktop app/i;

test.each([
  { name: "browser, signed out", desktop: false, compact: false, phase: "signed-out" as const },
  { name: "browser, signed in", desktop: false, compact: false, phase: "connected" as const },
  { name: "compact browser", desktop: false, compact: true, phase: "connected" as const },
  { name: "desktop app", desktop: true, compact: false, phase: "connected" as const },
  { name: "compact desktop app", desktop: true, compact: true, phase: "connected" as const },
])(
  "no Business or Enterprise offer in the $name, even when the server sells Business",
  async ({ desktop, compact, phase }) => {
    state.phase = phase;
    state.desktop = desktop;
    state.compact = compact;
    const calls: Array<Record<string, unknown>> = [];
    state.billing = async (input) => {
      calls.push(input);
      return YEARLY_STATUS;
    };
    const view = await render();
    try {
      expect(upgradeButtons(view.container).map((button) => button.textContent)).toEqual([
        "Upgrade to Amble Premium",
        "Upgrade to Amble Pro",
      ]);
      expect(view.container.textContent).not.toMatch(TEAM_OFFER_COPY);
      expect(view.container.querySelector('[data-testid^="account-upgrade-team"]')).toBeNull();
      expect(view.container.querySelector('[data-testid^="account-upgrade-business"]')).toBeNull();
      // Pressing every control that is left never starts a Business checkout.
      for (const button of buttons(view.container)) await act(async () => button.click());
      expect(calls.some((call) => call.tier === "business")).toBe(false);
      expect(calls.some((call) => call.seats !== undefined)).toBe(false);
    } finally {
      await view.close();
    }
  },
);

const BUSINESS_HELD_STATUS = {
  ...YEARLY_STATUS,
  status: "active",
  interval: "month",
  tier: "business",
  seats: 5,
  paidUntil: "2026-12-16T00:00:00.000Z",
  cancelAtPeriodEnd: false,
};

test("an existing Business account keeps seat management, the billing portal and cancellation", async () => {
  state.phase = "connected";
  const calls: Array<Record<string, unknown>> = [];
  state.billing = async (input) => {
    calls.push(input);
    return BUSINESS_HELD_STATUS;
  };
  const view = await render();
  try {
    expect(pick(view.container, "account-upgrade-plan-term-text").textContent).toBe(
      "Billed monthly, 5 seats. Change the billing term or the number of seats in the billing portal.",
    );
    expect(pick(view.container, "account-upgrade-term").textContent).toBe("Renews on 16 Dec 2026.");
    const portal = buttons(view.container).find((b) => b.textContent === "Open billing portal")!;
    await act(async () => portal.click());
    expect(calls.filter((call) => call.action === "portal")).toHaveLength(1);
    const cancel = buttons(view.container).find((b) => b.textContent === "Cancel subscription")!;
    await act(async () => cancel.click());
    const confirm = buttons(view.container).find((b) => b.textContent === "Confirm cancellation")!;
    await act(async () => confirm.click());
    expect(calls.filter((call) => call.action === "portal")).toHaveLength(2);
    expect(calls.some((call) => call.action === "checkout")).toBe(false);
    // Premium and Pro stay downgrades until the paid period ends, and no team offer returns.
    expect(upgradeButtons(view.container).every((button) => button.disabled)).toBe(true);
    expect(view.container.querySelector('[data-testid^="account-upgrade-team"]')).toBeNull();
  } finally {
    await view.close();
  }
});

test("the billing overview still names a held Business plan, its seats and its portal", async () => {
  state.phase = "connected";
  const calls: Array<Record<string, unknown>> = [];
  state.billing = async (input) => {
    calls.push(input);
    return BUSINESS_HELD_STATUS;
  };
  const view = await render({}, BillingOverview);
  try {
    const plan = pick(view.container, "billing-plan");
    expect(plan.textContent).toContain("Amble Business");
    expect(plan.textContent).toContain("Billed monthly \u00b7 5 seats");
    expect(pick(view.container, "billing-renewal").textContent).toContain("Renews on 16 Dec 2026");
    await act(async () => pick(view.container, "billing-open-portal").click());
    expect(calls.filter((call) => call.action === "portal")).toHaveLength(1);
  } finally {
    await view.close();
  }
});

test("an annual Premium account is sent to the billing portal for Pro, not an in-place upgrade", async () => {
  state.phase = "connected";
  const calls: Array<Record<string, unknown>> = [];
  state.billing = async (input) => {
    calls.push(input);
    return {
      ...YEARLY_STATUS,
      status: "active",
      interval: "year",
      tier: "premium",
      aiTier: false,
      upgrade: null,
    };
  };
  const view = await render();
  try {
    expect(pick(view.container, "account-upgrade-plan-term-text").textContent).toContain(
      "Billed yearly",
    );
    const button = buttons(view.container).find((b) =>
      b.textContent?.startsWith("Change to Amble Pro in the billing portal"),
    )!;
    await act(async () => button.click());
    expect(calls.some((c) => c.action === "upgrade")).toBe(false);
    expect(calls).toContainEqual({ action: "portal" });
  } finally {
    await view.close();
  }
});

test("a Business account sees its seats and no referral offer", async () => {
  state.phase = "connected";
  state.billing = async () => ({
    ...YEARLY_STATUS,
    status: "active",
    interval: "month",
    tier: "business",
    seats: 5,
    referral: TIERED_REFERRAL,
  });
  const view = await render();
  try {
    expect(pick(view.container, "account-upgrade-plan-term-text").textContent).toContain("5 seats");
    expect(pick(view.container, "account-referral-none")).not.toBeNull();
    expect(pick(view.container, "account-referral-progress")).toBeNull();
  } finally {
    await view.close();
  }
});

test("a Pro account sees the Pro referral amount", async () => {
  state.phase = "connected";
  state.billing = async () => ({
    ...YEARLY_STATUS,
    status: "active",
    interval: "month",
    tier: "ai",
    aiTier: true,
    referral: TIERED_REFERRAL,
  });
  const view = await render();
  try {
    expect(pick(view.container, "account-referral-progress").textContent).toContain("$10");
  } finally {
    await view.close();
  }
});

test("the request-invalid, tier-unavailable and setup codes each get their own message", async () => {
  const { messageFor } = await import("./upgrade");
  const messages = new Set(
    ["BILLING_REQUEST_INVALID", "BILLING_TIER_UNAVAILABLE", "BILLING_SETUP_REQUIRED"].map((code) =>
      messageFor(code),
    ),
  );
  expect(messages.size).toBe(3);
  // The app sells no seat plan, so the refusal names only the choice a person can make.
  expect(messageFor("BILLING_REQUEST_INVALID")).toContain("billing term");
  expect(messageFor("BILLING_REQUEST_INVALID")).not.toMatch(TEAM_OFFER_COPY);
});

/**
 * A Stripe plan bought on another computer: this computer has no subscription row, so `status`
 * reads "free", while the account holds the plan and the Stripe customer.
 */
const OTHER_COMPUTER_PRO = {
  ...LICENCE_ONLY_AI,
  interval: null,
  paidUntil: null,
  hasCustomer: true,
  store: null,
};

async function renderBilling(status: Record<string, unknown>, surface = BillingOverview) {
  state.phase = "connected";
  const calls: Array<{ action: string }> = [];
  state.billing = async (input) => {
    calls.push(input);
    return status;
  };
  return { calls, view: await render({}, surface) };
}

test("a Pro plan bought on another computer opens the billing portal from the overview", async () => {
  const { calls, view } = await renderBilling(OTHER_COMPUTER_PRO);
  try {
    expect(view.container.textContent).not.toContain("not billed through a card subscription");
    expect(pick(view.container, "billing-portal").textContent).toContain("Manage or cancel");
    await act(async () => pick(view.container, "billing-open-portal").click());
    expect(calls.filter((call) => call.action === "portal")).toHaveLength(1);
  } finally {
    await view.close();
  }
});

test("a Pro plan bought on another computer can be cancelled in the portal", async () => {
  const { calls, view } = await renderBilling(OTHER_COMPUTER_PRO, SubscriptionSection);
  try {
    const cancel = buttons(view.container).find((b) => b.textContent === "Cancel subscription")!;
    await act(async () => cancel.click());
    const confirm = buttons(view.container).find((b) => b.textContent === "Confirm cancellation")!;
    await act(async () => confirm.click());
    expect(calls.filter((call) => call.action === "portal")).toHaveLength(1);
  } finally {
    await view.close();
  }
});

test("a lapsed account with a Stripe customer still reaches its invoices", async () => {
  const { calls, view } = await renderBilling({
    ...FREE_STATUS,
    tier: "free",
    hasCustomer: true,
  });
  try {
    await act(async () => pick(view.container, "billing-open-portal").click());
    expect(calls.filter((call) => call.action === "portal")).toHaveLength(1);
  } finally {
    await view.close();
  }
});

/** A billing function older than the `store` field cannot say whether an app store bills. */
const OLDER_SERVER_PRO = {
  ...LICENCE_ONLY_AI,
  interval: null,
  paidUntil: null,
  hasCustomer: true,
};

test("a reply that does not report the store offers no Stripe cancellation", async () => {
  const plans = await renderBilling(OLDER_SERVER_PRO, SubscriptionSection);
  try {
    expect(buttons(plans.view.container).some((b) => b.textContent === "Cancel subscription")).toBe(
      false,
    );
  } finally {
    await plans.view.close();
  }
  const overview = await renderBilling(OLDER_SERVER_PRO);
  try {
    const row = pick(overview.view.container, "billing-portal");
    expect(row.textContent).toContain("Stripe billing portal");
    expect(row.textContent).not.toMatch(/cancel/i);
    await act(async () => pick(overview.view.container, "billing-open-portal").click());
    expect(overview.calls.filter((call) => call.action === "portal")).toHaveLength(1);
  } finally {
    await overview.view.close();
  }
});

test("this computer's own subscription is cancelled in the portal without a store field", async () => {
  const { view } = await renderBilling(
    { ...OLDER_SERVER_PRO, status: "active" },
    SubscriptionSection,
  );
  try {
    expect(buttons(view.container).some((b) => b.textContent === "Cancel subscription")).toBe(true);
  } finally {
    await view.close();
  }
});

test.each([
  ["apple", "Manage in the App Store", "https://apps.apple.com/account/subscriptions"],
  ["google", "Manage in Google Play", "https://play.google.com/store/account/subscriptions"],
])("a plan bought through %s points to that store's subscriptions", async (store, label, url) => {
  const status = { ...LICENCE_ONLY_AI, hasCustomer: false, store };
  const { view } = await renderBilling(status);
  try {
    expect(pick(view.container, "billing-portal")).toBeNull();
    expect(pick(view.container, "billing-portal-unavailable")).toBeNull();
    expect(view.container.textContent).not.toContain("Contact support");
    const button = buttons(view.container).find((b) => b.textContent === label)!;
    await act(async () => button.click());
    expect(openExternal).toHaveBeenCalledWith(url);
  } finally {
    await view.close();
  }
});

test("a store plan with an older Stripe customer offers both, and no Stripe cancellation", async () => {
  const status = { ...LICENCE_ONLY_AI, hasCustomer: true, store: "google" };
  const overview = await renderBilling(status);
  try {
    expect(pick(overview.view.container, "billing-store")).not.toBeNull();
    expect(pick(overview.view.container, "billing-portal")).not.toBeNull();
  } finally {
    await overview.view.close();
  }
  const plans = await renderBilling(status, SubscriptionSection);
  try {
    expect(buttons(plans.view.container).some((b) => b.textContent === "Cancel subscription")).toBe(
      false,
    );
  } finally {
    await plans.view.close();
  }
});

test("only a plan with no Stripe customer and no store purchase asks to contact support", async () => {
  const { view } = await renderBilling({ ...LICENCE_ONLY_AI, hasCustomer: false, store: null });
  try {
    expect(pick(view.container, "billing-portal-unavailable").textContent).toContain(
      "Contact support",
    );
    expect(pick(view.container, "billing-portal")).toBeNull();
    expect(pick(view.container, "billing-store")).toBeNull();
  } finally {
    await view.close();
  }
});

test("a portal that cannot open says why on the overview", async () => {
  state.phase = "connected";
  state.billing = async (input) =>
    input.action === "portal" ? { code: "BILLING_UNAVAILABLE" } : OTHER_COMPUTER_PRO;
  const view = await render({}, BillingOverview);
  try {
    await act(async () => pick(view.container, "billing-open-portal").click());
    expect(pick(view.container, "billing-portal-error")).not.toBeNull();
  } finally {
    await view.close();
  }
});

const FOUNDING_STATUS = {
  ...YEARLY_STATUS,
  founding: { priceCents: 800, limit: 100, member: false, remaining: 37 },
};

test("the founding price shows on monthly Premium and checkout asks for it", async () => {
  state.phase = "connected";
  const calls: Array<Record<string, unknown>> = [];
  state.billing = async (input) => {
    calls.push(input);
    return input.action === "checkout"
      ? { enabled: true, status: "free", code: null }
      : FOUNDING_STATUS;
  };
  const view = await render();
  try {
    expect(pick(view.container, "account-upgrade-plan-premium-price").textContent).toContain("$8");
    expect(pick(view.container, "account-upgrade-plan-premium-founding").textContent).toContain(
      "normally $15. 37 of 100 left.",
    );
    expect(pick(view.container, "account-upgrade-plan-ai-founding")).toBeNull();
    const button = buttons(view.container).find(
      (b) => b.textContent === "Upgrade to Amble Premium",
    )!;
    await act(async () => button.click());
    expect(calls).toContainEqual({
      action: "checkout",
      interval: "month",
      tier: "premium",
      founding: true,
    });
  } finally {
    await view.close();
  }
});

test("the founding price is not quoted for yearly Premium", async () => {
  state.phase = "connected";
  const calls: Array<Record<string, unknown>> = [];
  state.billing = async (input) => {
    calls.push(input);
    return input.action === "checkout"
      ? { enabled: true, status: "free", code: null }
      : FOUNDING_STATUS;
  };
  const view = await render();
  try {
    await act(async () => pick(view.container, "account-upgrade-term-year").click());
    expect(pick(view.container, "account-upgrade-plan-premium-founding")).toBeNull();
    const button = buttons(view.container).find(
      (b) => b.textContent === "Upgrade to Amble Premium",
    )!;
    await act(async () => button.click());
    expect(calls).toContainEqual({ action: "checkout", interval: "year", tier: "premium" });
  } finally {
    await view.close();
  }
});
