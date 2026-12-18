import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Purchase } from "./controller";
import { SubscriptionSection, forgetLastKnown } from "./section.native";
import { RetainedPanelActivity } from "@/components/retained-panel";

const authority = vi.hoisted(() => ({ userId: "user" as string | null, generation: 0 }));
/** The server's plan projection for an account that holds `tier` through Apple. */
const held = (tier: "premium" | "ai", ending = false, source = "apple") => ({
  tier,
  source,
  ending,
  expiresAt: Date.parse("2027-01-01T00:00:00Z"),
  overlap: false,
  cloudIncluded: tier === "ai",
});
const accountBridge = vi.hoisted(() => ({
  request: vi.fn(),
  token: vi.fn(async () => "test-access" as string | null),
  listeners: new Set<() => void>(),
}));
afterEach(() => vi.useRealTimers());
vi.mock("react-i18next", async () => {
  const { subscriptionStatusResources } =
    await import("../../../i18n/resources/subscription-status");
  const { purchaseHostNoteResources } = await import("../../../i18n/resources/purchase-host-note");
  const { planCardResources } = await import("../../../i18n/resources/plan-card");
  const resources = {
    planCard: planCardResources.en,
    purchaseHostNote: purchaseHostNoteResources.en,
    mobileSubscriptionRead: subscriptionStatusResources.en,
  };
  const t = (key: string, values?: Record<string, unknown>) => {
    let text: unknown = resources;
    for (const part of key.split(".")) text = (text as Record<string, unknown>)[part];
    return String(text).replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(values?.[name]));
  };
  return { useTranslation: () => ({ t }) };
});
beforeEach(() => {
  vi.clearAllMocks();
  forgetLastKnown();
  accountBridge.token.mockResolvedValue("test-access");
  accountBridge.listeners.clear();
  authority.userId = "user";
  authority.generation = 0;
  store.restore.mockResolvedValue([]);
  store.product.mockImplementation(async (id: string) => ({
    price: id === "monthly-ai" ? "$99.99" : "$15.00",
  }));
  accountBridge.request.mockImplementation(async () => ({
    phase: authority.userId ? "connected" : "signed-out",
    userId: authority.userId,
  }));
});
const store = vi.hoisted(() => ({
  success: null as null | ((purchase: Purchase) => void),
  product: vi.fn(async (id: string) => ({ price: id === "monthly-ai" ? "$99.99" : "$15.00" })),
  buy: vi.fn(async () => {}),
  finish: vi.fn(async () => {}),
  dispose: vi.fn(),
  manage: vi.fn(async () => {}),
  restore: vi.fn(async (): Promise<Purchase[]> => []),
}));
vi.mock("react-native", () => ({
  Platform: { OS: "ios" },
  View: ({ children, testID }: { children: React.ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
  Text: ({ children, testID }: { children: React.ReactNode; testID?: string }) => (
    <span data-testid={testID}>{children}</span>
  ),
  StyleSheet: {
    create: (styles: unknown) => styles,
    compose: (...styles: unknown[]) => Object.assign({}, ...styles),
  },
}));
vi.mock("react-native-unistyles", () => ({
  StyleSheet: {
    create: (factory: (theme: unknown) => unknown) =>
      factory({
        spacing: new Proxy({}, { get: () => 4 }),
        colors: {
          surface1: "#111",
          border: "#333",
          borderAccent: "#555",
          foreground: "#fff",
          foregroundMuted: "#aaa",
          palette: { red: { 300: "#f00" } },
        },
        borderRadius: { lg: 8, full: 999 },
        fontSize: { sm: 12, base: 16, xl: 20 },
        fontWeight: { medium: "500", semibold: "600" },
      }),
  },
}));
vi.mock("@/components/settings/headings/settings-section", () => ({
  SettingsSection: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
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
    onPress(): void;
    testID?: string;
  }) => (
    <button type="button" disabled={disabled} onClick={onPress} data-testid={testID}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/status-badge", () => ({
  StatusBadge: ({ label }: { label: string }) => <span>{label}</span>,
}));
vi.mock("./policy.native", () => ({ SubscriptionPolicy: () => null }));
vi.mock("@/features/account-billing/account", () => ({
  getAccountBridge: () => ({ request: accountBridge.request }),
  getAccountSessionGeneration: () => authority.generation,
  isAccountSessionCurrent: (userId: string, generation: number) =>
    authority.userId === userId && authority.generation === generation,
  getAccountAccessToken: accountBridge.token,
  subscribeAccountSession: (listener: () => void) => {
    accountBridge.listeners.add(listener);
    return () => accountBridge.listeners.delete(listener);
  },
  accountServiceConfiguration: () => ({ url: "https://fixture.invalid", key: "public" }),
}));
vi.mock("./native-store", () => ({
  createNativeStore: () => ({
    start: async (success: (purchase: Purchase) => void) => {
      store.success = success;
    },
    product: store.product,
    buy: store.buy,
    finish: store.finish,
    restore: store.restore,
    dispose: store.dispose,
  }),
  openStoreSubscriptions: store.manage,
}));

test.each([false, true])(
  "mobile Settings verifies checkout and cancels retired account preparation (signout=%s)",
  async (signout) => {
    vi.stubGlobal("React", React);
    const dom = new JSDOM('<div id="root"></div>');
    vi.stubGlobal("window", dom.window);
    vi.stubGlobal("document", dom.window.document);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const requests: string[] = [];
    let prepared!: (response: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, input: RequestInit) => {
        const body = JSON.parse(String(input.body));
        requests.push(body.action);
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
              googleBasePlanId: "base",
              googleAiBasePlanId: "base-ai",
              termsUrl: "https://fixture.invalid/terms",
              privacyUrl: "https://fixture.invalid/privacy",
            },
          });
        if (body.action === "prepare") {
          if (signout)
            return new Promise<Response>((resolve) => {
              prepared = resolve;
            });
          return Response.json({ bindingId: "binding", productId: "monthly" });
        }
        if (body.action === "verify")
          return Response.json({ verified: true, scope: "account", status: "active" });
        return Response.json({ scope: "account", status: "free" });
      }),
    );
    const container = dom.window.document.getElementById("root")!;
    const root = createRoot(container);
    try {
      await act(async () => {
        root.render(<SubscriptionSection />);
      });
      const button = Array.from(container.querySelectorAll("button")).find((element) =>
        element.textContent?.includes("Subscribe —"),
      );
      expect(button?.textContent).toContain("$15.00");
      // The short plan cards precede checkout; the full limits wait to be asked for.
      expect(container.textContent).not.toContain("Included on every plan");
      expect(container.textContent).toContain("Everything in Amble Premium, plus:");
      expect(container.textContent).toContain("Choose Amble Pro");
      // Signed in: the plan names the signed-in account without requiring a computer, before the plan cards, and
      // Subscribe stays untouched. No phone-versus-host comparison is rendered here.
      const text = container.textContent ?? "";
      const note =
        "Your subscription applies to your account. No computer connection is needed to subscribe.";
      expect(text).toContain(note);
      expect(text.indexOf(note)).toBeLessThan(text.indexOf("Everything in Amble Premium, plus:"));
      expect(text).not.toContain("is signed in with a different account");
      await act(async () => {
        button!.click();
      });
      if (signout) {
        authority.userId = null;
        authority.generation++;
        await act(async () => {
          prepared(Response.json({ bindingId: "binding", productId: "monthly" }));
        });
        // No five-second polling tick or component disposal has happened yet.
        expect(store.dispose).not.toHaveBeenCalled();
        expect(store.buy).not.toHaveBeenCalled();
        expect(store.finish).not.toHaveBeenCalled();
        return;
      }
      expect(store.buy).toHaveBeenCalledWith("monthly", "binding", "base");
      expect(container.textContent).not.toContain("Pro is active");
      await act(async () => {
        store.success!({ id: "123", productId: "monthly", purchaseState: "purchased" });
      });
      expect(requests).toContain("verify");
      expect(store.finish).toHaveBeenCalledOnce();
      expect(container.textContent).toContain("Your subscription is active for this account");
    } finally {
      await act(async () => root.unmount());
      dom.window.close();
      vi.unstubAllGlobals();
    }
  },
);

test("signed out still renders both plans with a sign-in route instead of vanishing", async () => {
  authority.userId = null;
  vi.stubGlobal("React", React);
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const onSignIn = vi.fn();
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(<SubscriptionSection onSignIn={onSignIn} />);
    });
    await act(async () => undefined);
    const text = container.textContent ?? "";
    expect(text).toContain("Amble Premium");
    expect(text).toContain("Amble Pro");
    expect(text).toContain("A cloud computer: 100 running hours and 10 GiB of storage");
    // The host-account note is for signed-in subscribers; the sign-in prompt explains accounts.
    expect(text).not.toContain("No computer connection is needed to subscribe.");
    const signIn = Array.from(container.querySelectorAll("button")).find(
      (element) => element.textContent === "Sign in to subscribe",
    );
    expect(signIn).not.toBeUndefined();
    await act(async () => {
      signIn!.click();
    });
    expect(onSignIn).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    vi.unstubAllGlobals();
  }
});

test("signed out explains what a subscription adds with grounded, scannable plan cards", async () => {
  authority.userId = null;
  vi.stubGlobal("React", React);
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  const onSignIn = vi.fn();
  try {
    await act(async () => {
      root.render(<SubscriptionSection onSignIn={onSignIn} />);
    });
    await act(async () => undefined);
    const text = container.textContent ?? "";
    // Both tiers render as short cards drawn from plan-facts.json, never the AI spend cap.
    expect(text).toContain("Amble Premium");
    expect(text).toContain("Work from anywhere");
    expect(text).not.toContain("host computers");
    expect(text).toContain("Amble Pro");
    expect(text).toContain("A cloud computer: 100 running hours and 10 GiB of storage");
    expect(text).toContain("Everything in Amble Premium, plus:");
    expect(text.match(/Recommended/g)).toHaveLength(1);
    // The recommendation is Amble Premium, so only the Pro card carries the badge.
    const premiumCard = container.querySelector(
      '[data-testid="account-subscription-plan-premium"]',
    )!;
    const aiCard = container.querySelector('[data-testid="account-subscription-plan-ai"]')!;
    expect((premiumCard.textContent?.match(/Recommended/g) ?? []).length).toBe(1);
    expect((aiCard.textContent?.match(/Recommended/g) ?? []).length).toBe(0);
    // The internal AI allowance is never stated.
    expect(text).not.toContain("usage cap");
    expect(text).not.toMatch(/\$\s?50\b/);
    expect(text).not.toContain("Included on every plan");
    const toggle = Array.from(container.querySelectorAll("button")).find(
      (element) => element.textContent === "See all limits",
    )!;
    await act(async () => toggle.click());
    for (const line of [
      "Included on every plan",
      "End-to-end encrypted relay messaging",
      "Team features under User access",
      "Amble Cloud: 100 running hours and 10 GiB of storage",
    ]) {
      expect(container.textContent).toContain(line);
    }
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    vi.unstubAllGlobals();
  }
});

test("the account request does not rely on AbortSignal.timeout, absent under React Native's polyfill", async () => {
  vi.stubGlobal("React", React);
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // react-native replaces the global AbortSignal with abort-controller's, which
  // has no static `timeout`; the old call threw before fetch ever ran.
  vi.stubGlobal("AbortSignal", function AbortSignalPolyfill() {});
  const requests: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, input: RequestInit) => {
      const body = JSON.parse(String(input.body));
      requests.push(body.action);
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
            google: null,
            googleAi: null,
            googleBasePlanId: null,
            googleAiBasePlanId: null,
            termsUrl: "https://fixture.invalid/terms",
            privacyUrl: "https://fixture.invalid/privacy",
          },
        });
      return Response.json({ scope: "account", status: "free" });
    }),
  );
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(<SubscriptionSection />);
    });
    await act(async () => undefined);
    expect(requests).toContain("account");
    expect(container.textContent).toContain("Subscribe —");
    expect(container.textContent).not.toContain("Store subscriptions are unavailable");
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    vi.unstubAllGlobals();
  }
});

/**
 * Render the native account subscription against minimal store/backend fixtures.
 */
async function renderAccount(
  prepare?: () => Response | Promise<Response>,
  account?: () => Response | Promise<Response>,
  status?: () => Response | Promise<Response>,
  verify?: () => Response | Promise<Response>,
  onVerifiedStatus?: () => void,
) {
  vi.stubGlobal("React", React);
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const requests: Array<Record<string, unknown>> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, input: RequestInit) => {
      const body = JSON.parse(String(input.body));
      requests.push(body);
      if (body.action === "account" && account) return account();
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
            googleBasePlanId: "base",
            googleAiBasePlanId: "base-ai",
            termsUrl: "https://fixture.invalid/terms",
            privacyUrl: "https://fixture.invalid/privacy",
          },
        });
      if (body.action === "prepare")
        return prepare ? prepare() : Response.json({ bindingId: "binding", productId: "monthly" });
      if (body.action === "verify")
        return verify
          ? verify()
          : Response.json({ verified: true, scope: "account", status: "active" });
      if (body.action === "status" && status) return status();
      return Response.json({ scope: "account", status: "free" });
    }),
  );
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  const surface = (active = true) => (
    <RetainedPanelActivity active={active}>
      <SubscriptionSection onVerifiedStatus={onVerifiedStatus} />
    </RetainedPanelActivity>
  );
  await act(async () => {
    root.render(surface());
  });
  await act(async () => undefined);
  const buttons = () => Array.from(container.querySelectorAll("button"));
  return {
    container,
    requests,
    visible: async (active: boolean) => {
      await act(async () => root.render(surface(active)));
    },
    find: (text: string) => buttons().find((element) => element.textContent?.includes(text)),
    click: async (text: string) => {
      const button = buttons().find((element) => element.textContent?.includes(text));
      expect(button, `button containing ${text}`).not.toBeUndefined();
      await act(async () => {
        button!.click();
      });
    },
    cleanup: async () => {
      await act(async () => root.unmount());
      dom.window.close();
      vi.unstubAllGlobals();
    },
  };
}

test("the selected card immediately shows pending, deduplicates taps and records pre-store timing", async () => {
  vi.stubEnv("EXPO_PUBLIC_SUBSCRIPTION_TIMINGS", "true");
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  const prepared: Array<(response: Response) => void> = [];
  const ui = await renderAccount(
    () =>
      new Promise((resolve) => {
        prepared.push(resolve);
      }),
  );
  try {
    vi.useFakeTimers();
    const button = ui.container.querySelector<HTMLButtonElement>(
      '[data-testid="account-subscription-buy"]',
    )!;
    // Both purchasable plans are warmed in the background as soon as the plan is known.
    expect(ui.requests.filter((body) => body.action === "prepare")).toHaveLength(2);
    await act(async () => {
      button.click();
      button.click();
    });
    expect(button.disabled).toBe(true);
    expect(button.textContent).toBe("Opening App Store…");
    expect(ui.requests.filter((body) => body.action === "prepare")).toHaveLength(2);
    expect(store.buy).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1200);
      prepared.forEach((resolve) =>
        resolve(Response.json({ bindingId: "binding", productId: "monthly" })),
      );
    });
    expect(store.buy).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledWith(
      "[Amble subscriptions]",
      "store-requested",
      expect.any(Number),
    );
    const stages = log.mock.calls.map((args) => args[1]);
    expect(stages).toContain("account-ready");
    expect(stages).toContain("access-token");
    expect(stages).toContain("prepare-response");
    expect(stages.at(-1)).toBe("store-requested");
  } finally {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    log.mockRestore();
    await ui.cleanup();
  }
});

test("preparation deadline includes account readiness and prevents a late request or store sheet", async () => {
  let prepares = 0;
  const ui = await renderAccount(() => {
    prepares++;
    // The warmed preparation is refused, so the tap prepares again from scratch.
    return prepares === 1
      ? Response.json({ code: "STORE_STATUS_FAILED" }, { status: 503 })
      : Response.json({ bindingId: "binding", productId: "monthly" });
  });
  let ready!: (reply: { userId: string }) => void;
  accountBridge.request.mockReturnValueOnce(
    new Promise((resolve) => {
      ready = resolve;
    }),
  );
  try {
    const requests = () => ui.requests.filter((body) => body.action === "prepare").length;
    const before = requests();
    vi.useFakeTimers();
    await ui.click("Subscribe");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30000);
    });
    expect(ui.container.textContent).toContain("We couldn’t confirm the subscription");
    expect(ui.find("Restore purchases")?.disabled).toBe(false);
    await act(async () => {
      ready({ userId: "user" });
    });
    expect(requests()).toBe(before);
    expect(store.buy).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
    await ui.cleanup();
  }
});

test("Account return verifies subscription status automatically without resetting the selected plan", async () => {
  const verified = vi.fn();
  let status = "free";
  const ui = await renderAccount(
    undefined,
    undefined,
    () => Response.json({ scope: "account", status, verified: true }),
    undefined,
    verified,
  );
  try {
    await ui.click("Choose Amble Pro");
    expect(ui.find("Subscribe — $99.99")?.disabled).toBe(false);
    const priceReads = store.product.mock.calls.length;
    verified.mockClear();
    await ui.visible(false);
    status = "active";
    await ui.visible(true);
    expect(ui.container.textContent).toContain("Your subscription is active for this account");
    expect(verified).toHaveBeenCalledOnce();
    expect(store.product).toHaveBeenCalledTimes(priceReads);
    await ui.visible(false);
    status = "free";
    await ui.visible(true);
    expect(ui.find("Subscribe — $99.99")?.disabled).toBe(false);
    expect(store.buy).not.toHaveBeenCalled();
  } finally {
    await ui.cleanup();
  }
});

test.each(["active", "ending", "free"])(
  "missing default Pro SKU still verifies the account's %s status and keeps checkout safe",
  async (status) => {
    store.product.mockRejectedValueOnce(new Error("STORE_PRODUCT_UNAVAILABLE"));
    const ui = await renderAccount(undefined, undefined, () =>
      Response.json({
        verified: true,
        scope: "account",
        status,
        tier: "ai",
        ...(status === "free" ? {} : { entitlement: held("ai", status === "ending") }),
      }),
    );
    try {
      expect(ui.requests.some((body) => body.action === "status")).toBe(true);
      expect(store.buy).not.toHaveBeenCalled();
      expect(store.finish).not.toHaveBeenCalled();
      if (status === "free") {
        const checkout = ui.container.querySelector<HTMLButtonElement>(
          '[data-testid="account-subscription-buy"]',
        );
        expect(checkout?.disabled).toBe(true);
        expect(ui.find("Retry store connection")).not.toBeUndefined();
        await ui.click("Retry store connection");
        expect(ui.find("Subscribe —")?.disabled).toBe(false);
      } else {
        expect(ui.container.textContent).toContain(
          status === "active" ? "Your subscription is active" : "Renewal is cancelled",
        );
        expect(ui.find("Retry store connection")).toBeUndefined();
        expect(ui.container.querySelector('[data-testid="account-subscription-buy"]')).toBeNull();
      }
    } finally {
      await ui.cleanup();
    }
  },
);

test("a failed SKU lookup retired by sign-out never refreshes the previous account", async () => {
  let rejectProduct!: (error: Error) => void;
  store.product.mockImplementationOnce(
    () =>
      new Promise((_resolve, reject) => {
        rejectProduct = reject;
      }),
  );
  const ui = await renderAccount();
  try {
    // The first status read starts with the store connection; only a read caused by the
    // retired account's failed lookup would be a second one.
    const statusReads = () => ui.requests.filter((body) => body.action === "status").length;
    const before = statusReads();
    authority.userId = null;
    authority.generation++;
    await act(async () => rejectProduct(new Error("STORE_PRODUCT_UNAVAILABLE")));
    expect(statusReads()).toBe(before);
    expect(store.buy).not.toHaveBeenCalled();
    expect(store.finish).not.toHaveBeenCalled();
  } finally {
    await ui.cleanup();
  }
});

test("the subscription surface is account-scoped and never renders device selection", async () => {
  const ui = await renderAccount();
  try {
    expect(ui.container.textContent).toContain("Subscription for your Amble account");
    expect(ui.find("Subscribe —")).not.toBeUndefined();
    expect(ui.container.textContent).not.toContain("Which computer");
    expect(ui.container.textContent).not.toContain("Computer host-");
  } finally {
    await ui.cleanup();
  }
});

test.each(["active", "ending"])(
  "an existing %s subscription is shown when the selected store product is unavailable",
  async (status) => {
    store.product.mockRejectedValueOnce(new Error("STORE_PRODUCT_UNAVAILABLE"));
    const ui = await renderAccount(undefined, undefined, () =>
      Response.json({
        verified: true,
        scope: "account",
        status,
        entitlement: held("premium", status === "ending"),
      }),
    );
    try {
      expect(ui.requests.some((body) => body.action === "status")).toBe(true);
      expect(ui.container.textContent).not.toContain("We couldn’t confirm the subscription");
      expect(ui.find("Subscription unavailable")).toBeUndefined();
      expect(ui.find("Manage or cancel in the App Store")?.disabled).toBe(false);
      expect(ui.find("Restore purchases")?.disabled).toBe(false);
      expect(store.buy).not.toHaveBeenCalled();
    } finally {
      await ui.cleanup();
    }
  },
);

test("an unavailable store product keeps checkout disabled and can be retried on a free account", async () => {
  store.product.mockRejectedValueOnce(new Error("STORE_PRODUCT_UNAVAILABLE"));
  const ui = await renderAccount();
  try {
    expect(ui.requests.some((body) => body.action === "status")).toBe(true);
    expect(ui.find("Subscription unavailable")?.disabled).toBe(true);
    expect(ui.find("Retry store connection")?.disabled).toBe(false);
    await ui.click("Retry store connection");
    expect(ui.find("Subscribe — $15.00 / month")?.disabled).toBe(false);
    expect(store.buy).not.toHaveBeenCalled();
  } finally {
    await ui.cleanup();
  }
});

test.each(["premium", "ai"] as const)(
  "the selected %s card has one priced purchase action and starts its own store product",
  async (tier) => {
    const productId = tier === "ai" ? "monthly-ai" : "monthly";
    const ui = await renderAccount(() => Response.json({ bindingId: "binding", productId }));
    try {
      if (tier === "ai") await ui.click("Choose Amble Pro");
      const card = ui.container.querySelector(`[data-testid="account-subscription-plan-${tier}"]`)!;
      const purchase = card.querySelector<HTMLButtonElement>(
        '[data-testid="account-subscription-buy"]',
      );
      expect(purchase).not.toBeNull();
      expect(purchase?.textContent).toBe(
        `Subscribe — ${tier === "ai" ? "$99.99" : "$15.00"} / month`,
      );
      expect(purchase?.disabled).toBe(false);
      expect(
        ui.container.querySelectorAll('[data-testid="account-subscription-buy"]'),
      ).toHaveLength(1);
      const prepares = () => ui.requests.filter((body) => body.action === "prepare").length;
      const warmed = prepares();
      await act(async () => purchase!.click());
      // The background warm-up is reused; the tap adds no new preparation request.
      expect(prepares()).toBe(warmed);
      expect(store.buy).toHaveBeenCalledExactlyOnceWith(
        productId,
        "binding",
        tier === "ai" ? "base-ai" : "base",
      );
      await act(async () => purchase!.click());
      expect(store.buy).toHaveBeenCalledOnce();
    } finally {
      await ui.cleanup();
    }
  },
);

test.each(["loading", "unavailable"])(
  "the selected card cannot start a purchase while its price is %s",
  async (availability) => {
    store.product.mockImplementation(async (id: string) => {
      if (id === "monthly-ai") return { price: "$99.99" };
      if (availability === "loading") return new Promise<{ price: string }>(() => {});
      throw new Error("STORE_PRODUCT_UNAVAILABLE");
    });
    const ui = await renderAccount();
    try {
      const card = ui.container.querySelector('[data-testid="account-subscription-plan-premium"]')!;
      const purchase = card.querySelector<HTMLButtonElement>("button")!;
      expect(purchase.disabled).toBe(true);
      expect(purchase.textContent).toBe(
        availability === "loading" ? "Loading price…" : "Subscription unavailable",
      );
      await act(async () => purchase.click());
      expect(store.buy).not.toHaveBeenCalled();
      expect(ui.find("Choose Amble Pro")?.disabled).toBe(false);
    } finally {
      await ui.cleanup();
    }
  },
);

test("switching plans cannot use the previous product's loaded checkout", async () => {
  let finishPrice!: (product: { price: string }) => void;
  const ui = await renderAccount(() =>
    Response.json({ bindingId: "binding", productId: "monthly-ai" }),
  );
  try {
    store.product.mockImplementation(async (id: string) =>
      id === "monthly-ai"
        ? new Promise<{ price: string }>((resolve) => {
            finishPrice = resolve;
          })
        : { price: "$15.00" },
    );
    await ui.click("Choose Amble Pro");
    const card = ui.container.querySelector('[data-testid="account-subscription-plan-ai"]')!;
    const purchase = card.querySelector<HTMLButtonElement>("button")!;
    expect(purchase.disabled).toBe(true);
    await act(async () => purchase.click());
    expect(store.buy).not.toHaveBeenCalled();
    await act(async () => finishPrice({ price: "$99.99" }));
    expect(purchase.disabled).toBe(false);
    expect(purchase.textContent).toBe("Subscribe — $99.99 / month");
    await act(async () => purchase.click());
    expect(store.buy).toHaveBeenCalledExactlyOnceWith("monthly-ai", "binding", "base-ai");
  } finally {
    await ui.cleanup();
  }
});

test("a late Free account read cannot reopen checkout after an unverified paid status", async () => {
  const prime = await renderAccount();
  await prime.cleanup();
  let finishAccount!: (response: Response) => void;
  const ui = await renderAccount(
    undefined,
    () =>
      new Promise<Response>((resolve) => {
        finishAccount = resolve;
      }),
    () => Response.json({ scope: "account", status: "active", verified: false }),
  );
  try {
    await act(async () =>
      finishAccount(
        Response.json({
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
            googleBasePlanId: "base",
            googleAiBasePlanId: "base-ai",
            termsUrl: "https://fixture.invalid/terms",
            privacyUrl: "https://fixture.invalid/privacy",
          },
        }),
      ),
    );
    const purchase = ui.container.querySelector<HTMLButtonElement>(
      '[data-testid="account-subscription-buy"]',
    );
    expect(purchase).not.toBeNull();
    expect(purchase?.disabled).toBe(true);
    await act(async () => purchase!.click());
    expect(store.buy).not.toHaveBeenCalled();
    expect(ui.find("Retry")?.disabled).toBe(false);
  } finally {
    await ui.cleanup();
  }
});

test("a replayed receipt that can never match is cleared and leaves checkout enabled", async () => {
  // Follows the controller (535d7d4ef7, 2b72d4839b): a leftover transaction the store keeps
  // redelivering is finished, not shown as a failure, so a new purchase sheet can still open.
  const ui = await renderAccount(undefined, undefined, undefined, () =>
    Response.json({ code: "STORE_PURCHASE_MISMATCH" }, { status: 409 }),
  );
  try {
    await act(async () => {
      store.success!({ id: "unfinished", productId: "monthly", purchaseState: "purchased" });
    });
    expect(store.finish).toHaveBeenCalledOnce();
    expect(ui.container.textContent).not.toContain("doesn’t match this Amble account");
    const card = ui.container.querySelector('[data-testid="account-subscription-plan-premium"]')!;
    const purchase = card.querySelector<HTMLButtonElement>("button")!;
    expect(purchase.disabled).toBe(false);
    expect(ui.find("Restore purchases")?.disabled).toBe(false);
  } finally {
    await ui.cleanup();
  }
});

test("both cards show their localized monthly prices before plan selection", async () => {
  store.product.mockImplementation(async (id: string) => ({
    price: id === "monthly-ai" ? "99,99 €" : "14,99 €",
  }));
  const ui = await renderAccount();
  try {
    const proCard = ui.container.querySelector(
      '[data-testid="account-subscription-plan-premium"]',
    )!;
    const aiCard = ui.container.querySelector('[data-testid="account-subscription-plan-ai"]')!;
    expect(proCard.textContent).toContain("14,99 € / month");
    expect(aiCard.textContent).toContain("99,99 € / month");
    expect(ui.find("Subscribe —")?.textContent).toBe("Subscribe — 14,99 € / month");
    expect(store.buy).not.toHaveBeenCalled();
    await ui.click("Choose Amble Pro");
    expect(store.product).toHaveBeenCalledWith("monthly-ai", "base-ai");
    expect(proCard.textContent).toContain("14,99 € / month");
    expect(aiCard.textContent).toContain("99,99 € / month");
    expect(ui.find("Subscribe —")?.textContent).toBe("Subscribe — 99,99 € / month");
  } finally {
    await ui.cleanup();
  }
});

test("a missing unselected price never borrows the selected price or blocks that checkout", async () => {
  store.product.mockImplementation(async (id: string) => {
    if (id === "monthly-ai") throw new Error("STORE_PRODUCT_UNAVAILABLE");
    return { price: "$15.00" };
  });
  const ui = await renderAccount();
  try {
    const aiCard = ui.container.querySelector('[data-testid="account-subscription-plan-ai"]')!;
    expect(aiCard.textContent).toContain("Price unavailable");
    expect(aiCard.textContent).not.toContain("$15.00");
    expect(ui.find("Subscribe — $15.00")?.disabled).toBe(false);
    await ui.click("Choose Amble Pro");
    expect(ui.find("Subscription unavailable")?.disabled).toBe(true);
    expect(ui.find("Retry store connection")?.disabled).toBe(false);
    expect(store.buy).not.toHaveBeenCalled();
  } finally {
    await ui.cleanup();
  }
});

test("late catalog prices from a retired account cannot update its cards", async () => {
  let finishAi!: (product: { price: string }) => void;
  store.product.mockImplementation(async (id: string) =>
    id === "monthly-ai"
      ? new Promise<{ price: string }>((resolve) => {
          finishAi = resolve;
        })
      : { price: "$15.00" },
  );
  const ui = await renderAccount();
  try {
    const aiCard = ui.container.querySelector('[data-testid="account-subscription-plan-ai"]')!;
    expect(aiCard.textContent).toContain("Loading price");
    authority.userId = null;
    authority.generation++;
    await act(async () => finishAi({ price: "stale price" }));
    expect(aiCard.textContent).not.toContain("stale price");
    expect(store.buy).not.toHaveBeenCalled();
  } finally {
    await ui.cleanup();
  }
});

test("a late unselected price cannot re-enable Subscribe during checkout", async () => {
  let finishAi!: (product: { price: string }) => void;
  store.product.mockImplementation(async (id: string) =>
    id === "monthly-ai"
      ? new Promise<{ price: string }>((resolve) => {
          finishAi = resolve;
        })
      : { price: "$15.00" },
  );
  const ui = await renderAccount();
  try {
    expect(ui.find("Subscribe —")?.disabled).toBe(false);
    await ui.click("Subscribe —");
    expect(store.buy).toHaveBeenCalledOnce();
    expect(ui.find("Opening App Store")?.disabled).toBe(true);
    await act(async () => finishAi({ price: "$99.99" }));
    expect(
      ui.container.querySelector('[data-testid="account-subscription-plan-ai"]')?.textContent,
    ).toContain("$99.99 / month");
    expect(ui.find("Opening App Store")?.disabled).toBe(true);
    expect(ui.find("Choose Amble Pro")?.disabled).toBe(true);
    expect(ui.container.textContent).toContain("Opening your device’s store");
    await ui.click("Opening App Store");
    expect(store.buy).toHaveBeenCalledOnce();
    expect(ui.requests.filter((body) => body.action === "prepare")).toHaveLength(2);
  } finally {
    await ui.cleanup();
  }
});

test("the purchase request carries account scope and no device identifier", async () => {
  const ui = await renderAccount();
  try {
    await ui.click("Subscribe —");
    const prepare = ui.requests.find(
      (body) => body.action === "prepare" && body.tier === "premium",
    );
    expect(prepare).toMatchObject({ action: "prepare", store: "apple", tier: "premium" });
    expect(prepare).not.toHaveProperty("hostId");
  } finally {
    await ui.cleanup();
  }
});

test("an account without a subscription anchor gets an account-level setup message", async () => {
  const ui = await renderAccount(() =>
    Response.json({ code: "STORE_ACCOUNT_NOT_READY" }, { status: 409 }),
  );
  try {
    await ui.click("Subscribe —");
    expect(ui.container.textContent).toContain("Finish setting up this Amble account");
    expect(ui.container.textContent).not.toContain("Choose a different computer");
  } finally {
    await ui.cleanup();
  }
});

test("paid status without a durable write withdraws offers until an authoritative refresh", async () => {
  let verified = false;
  const ui = await renderAccount(undefined, undefined, () =>
    Response.json({
      verified,
      scope: "account",
      status: "active",
      ...(verified ? { entitlement: held("premium") } : {}),
    }),
  );
  try {
    expect(ui.container.textContent).not.toContain("Your subscription is active");
    expect(ui.find("Subscribe —")).toBeUndefined();
    expect(store.buy).not.toHaveBeenCalled();
    expect(store.finish).not.toHaveBeenCalled();
    verified = true;
    await ui.click("Retry");
    expect(ui.container.textContent).toContain("Your subscription is active");
    expect(ui.find("Subscribe —")).toBeUndefined();
  } finally {
    await ui.cleanup();
  }
});

test("Restore verifies AI while Pro is selected, clears a receipt the account refuses", async () => {
  // Follows the controller: a restored receipt the store/account can never match is finished
  // silently (no checkout lock).
  store.restore.mockResolvedValue([
    { id: "77", productId: "monthly-ai", purchaseState: "purchased" },
  ]);
  const ui = await renderAccount(undefined, undefined, undefined, () =>
    Response.json({ code: "STORE_PURCHASE_MISMATCH" }, { status: 403 }),
  );
  try {
    await ui.click("Restore purchases");
    expect(ui.requests.some((body) => body.action === "verify" && body.proof === "77")).toBe(true);
    expect(ui.container.textContent).not.toContain("STORE_PURCHASE_MISMATCH");
    expect(store.finish).toHaveBeenCalledOnce();
    expect(store.buy).not.toHaveBeenCalled();
  } finally {
    await ui.cleanup();
  }
});

test("the store's own manage/cancel route sits beside Subscribe, Restore and Refresh", async () => {
  const ui = await renderAccount();
  try {
    expect(ui.find("Subscribe —")).not.toBeUndefined();
    expect(ui.find("Restore purchases")).not.toBeUndefined();
    expect(ui.find("Refresh subscription status")).not.toBeUndefined();
    expect(ui.find("Manage or cancel in the App Store")?.disabled).toBe(false);
    expect(
      ui.container.querySelectorAll('[data-testid="account-subscription-manage"]'),
    ).toHaveLength(1);
    const before = ui.requests.length;
    await ui.click("Manage or cancel in the App Store");
    expect(store.manage).toHaveBeenCalledOnce();
    // Opening the store makes no Amble service request; the store owns renewal.
    expect(ui.requests).toHaveLength(before);
    expect(ui.container.textContent).not.toContain("Couldn’t open the App Store");
  } finally {
    await ui.cleanup();
  }
});

test("a store that cannot open subscription management names the manual route", async () => {
  store.manage.mockRejectedValueOnce(new Error("STORE_UNAVAILABLE"));
  const ui = await renderAccount();
  try {
    await ui.click("Manage or cancel in the App Store");
    expect(ui.container.textContent).toContain(
      "Couldn’t open the App Store. Open Settings, then your name › Subscriptions",
    );
    // A later attempt clears the stale failure before retrying.
    await ui.click("Manage or cancel in the App Store");
    expect(store.manage).toHaveBeenCalledTimes(2);
    expect(ui.container.textContent).not.toContain("Couldn’t open the App Store");
  } finally {
    await ui.cleanup();
  }
});

test.each([
  ["unavailable", () => Response.json({ code: "STORE_REQUEST_FAILED" }, { status: 503 })],
  ["loading", () => new Promise<Response>(() => {})],
] as const)(
  "a signed-in subscriber can still manage in the store while the catalog is %s",
  async (catalogState, account) => {
    store.manage.mockRejectedValueOnce(new Error("STORE_UNAVAILABLE"));
    const ui = await renderAccount(undefined, account);
    try {
      expect(ui.container.textContent).toContain(
        catalogState === "loading"
          ? "Loading subscriptions…"
          : "Subscription status is unavailable",
      );
      // Purchase controls wait for the catalog; the store route does not.
      expect(ui.find("Subscribe —")).toBeUndefined();
      expect(ui.find("Restore purchases")).toBeUndefined();
      expect(ui.find("Retry") !== undefined).toBe(catalogState === "unavailable");
      const manage = ui.container.querySelectorAll('[data-testid="account-subscription-manage"]');
      expect(manage).toHaveLength(1);
      expect((manage[0] as HTMLButtonElement).disabled).toBe(false);
      await ui.click("Manage or cancel in the App Store");
      expect(store.manage).toHaveBeenCalledOnce();
      expect(ui.container.textContent).toContain(
        "Couldn’t open the App Store. Open Settings, then your name › Subscriptions",
      );
    } finally {
      await ui.cleanup();
    }
  },
);

function PollingHarness({ active }: { active: boolean }) {
  return (
    <RetainedPanelActivity active={active}>
      <SubscriptionSection />
    </RetainedPanelActivity>
  );
}

test("native account polling pauses while a retained panel is hidden and resumes when active", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("React", React);
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ scope: "account", status: "free" })),
  );
  const statusReads = () =>
    accountBridge.request.mock.calls.filter(
      ([arg]) => (arg as { action?: string } | undefined)?.action === "status",
    ).length;
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(<PollingHarness active />);
    });
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    const activeReads = statusReads();
    expect(activeReads).toBeGreaterThan(0);

    // Hidden: no further background reads.
    await act(async () => {
      root.render(<PollingHarness active={false} />);
    });
    await act(async () => {
      vi.advanceTimersByTime(15_000);
    });
    expect(statusReads()).toBe(activeReads);

    // Active again: polling resumes.
    await act(async () => {
      root.render(<PollingHarness active />);
    });
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(statusReads()).toBeGreaterThan(activeReads);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

const catalogFixture = {
  apple: "monthly",
  appleAi: "monthly-ai",
  google: "monthly",
  googleAi: "monthly-ai",
  googleBasePlanId: "base",
  googleAiBasePlanId: "base-ai",
  termsUrl: "https://fixture.invalid/terms",
  privacyUrl: "https://fixture.invalid/privacy",
};
const freePlan = {
  tier: "free",
  source: "none",
  ending: false,
  expiresAt: null,
  overlap: false,
  cloudIncluded: false,
};
const accountReply = (entitlement?: unknown) => () =>
  Response.json({
    catalog: catalogFixture,
    ...(entitlement === undefined ? {} : { entitlement }),
  });
type Ui = Awaited<ReturnType<typeof renderAccount>>;
test("first open waits for auth token readiness before reading the real plan", async () => {
  let ready!: (token: string) => void;
  accountBridge.token.mockReturnValue(
    new Promise((resolve) => {
      ready = resolve;
    }),
  );
  const ui = await renderAccount(undefined, accountReply(held("ai")), () =>
    Response.json({ scope: "account", status: "active", verified: true, entitlement: held("ai") }),
  );
  try {
    expect(ui.requests).toHaveLength(0);
    expect(ui.container.textContent).toContain("Loading subscriptions");
    expect(ui.container.textContent).not.toContain("couldn’t confirm");
    await act(async () => ready("test-access"));
    expect(ui.container.textContent).toContain("Your subscription is active");
    expect(ui.container.textContent).toContain("Current plan");
    expect(ui.container.textContent).not.toContain("couldn’t confirm");
    expect(ui.find("Subscribe —")).toBeUndefined();
  } finally {
    await ui.cleanup();
  }
});
test("first open reacts to account readiness without a polling tick or user action", async () => {
  accountBridge.request.mockResolvedValue({ phase: "signing-in", userId: null });
  const ui = await renderAccount(undefined, accountReply(held("ai")), () =>
    Response.json({ scope: "account", status: "active", verified: true, entitlement: held("ai") }),
  );
  try {
    expect(ui.requests).toHaveLength(0);
    expect(ui.container.textContent).toContain("Checking subscription status");
    accountBridge.request.mockResolvedValue({ phase: "connected", userId: "user" });
    await act(async () => {
      for (const listener of accountBridge.listeners) listener();
    });
    expect(ui.container.textContent).toContain("Your subscription is active");
    expect(ui.container.textContent).toContain("Current plan");
    expect(ui.container.textContent).not.toContain("couldn’t confirm");
  } finally {
    await ui.cleanup();
  }
});
test("first open recovers an early null auth token and shows the real plan automatically", async () => {
  vi.useFakeTimers();
  accountBridge.token.mockResolvedValueOnce(null).mockResolvedValue("test-access");
  const ui = await renderAccount(undefined, accountReply(held("ai")), () =>
    Response.json({ scope: "account", status: "active", verified: true, entitlement: held("ai") }),
  );
  try {
    expect(ui.requests).toHaveLength(0);
    expect(ui.container.textContent).toContain("Loading subscriptions");
    expect(ui.container.textContent).not.toContain("couldn’t confirm");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(ui.container.textContent).toContain("Your subscription is active");
    expect(offerText(ui, "ai")).toBe("Current plan");
    expect(ui.container.textContent).not.toContain("couldn’t confirm");
    expect(ui.find("Retry")).toBeUndefined();
  } finally {
    await ui.cleanup();
  }
});
test("first open when already ready shows the real paid plan", async () => {
  const ui = await renderAccount(undefined, accountReply(held("ai")), () =>
    Response.json({ scope: "account", status: "active", verified: true, entitlement: held("ai") }),
  );
  try {
    expect(ui.container.textContent).toContain("Your subscription is active");
    expect(offerText(ui, "ai")).toBe("Current plan");
    expect(ui.container.textContent).not.toContain("couldn’t confirm");
  } finally {
    await ui.cleanup();
  }
});
test("offline auth readiness shows a reachability error rather than a signed-out or billing failure", async () => {
  vi.useFakeTimers();
  accountBridge.request.mockRejectedValue(new Error("ACCOUNT_REQUEST_FAILED"));
  const ui = await renderAccount(undefined, accountReply(held("ai")), () =>
    Response.json({ scope: "account", status: "active", verified: true, entitlement: held("ai") }),
  );
  try {
    expect(ui.container.textContent).toContain("Checking subscription status");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    expect(ui.container.textContent).toContain("Can’t reach the subscription service");
    expect(ui.container.textContent).not.toContain("couldn’t confirm");
    expect(ui.container.textContent).not.toContain("Sign in to view");
    expect(ui.find("Retry")?.disabled).toBe(false);
    accountBridge.request.mockResolvedValue({ phase: "connected", userId: "user" });
    await ui.click("Retry");
    expect(ui.container.textContent).toContain("Your subscription is active");
  } finally {
    await ui.cleanup();
  }
});
test("offline status exhausts bounded retries, shows Retry, and preserves a fresh purchase offer", async () => {
  vi.useFakeTimers();
  let online = false;
  const status = vi.fn(() => {
    if (!online) throw new TypeError("Network request failed");
    return Response.json({ scope: "account", status: "free", entitlement: freePlan });
  });
  const ui = await renderAccount(undefined, accountReply(freePlan), status);
  try {
    expect(ui.container.textContent).toContain("Checking subscription status");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    expect(status).toHaveBeenCalledTimes(3);
    expect(ui.container.textContent).toContain("Can’t reach the subscription service");
    expect(ui.container.textContent).toContain("STORE_STATUS_FAILED");
    expect(ui.container.textContent).not.toContain("couldn’t confirm");
    expect(ui.find("Subscribe —")?.disabled).toBe(false);
    expect(ui.find("Retry")?.disabled).toBe(false);
    online = true;
    await ui.click("Retry");
    expect(ui.container.textContent).not.toContain("Can’t reach");
  } finally {
    await ui.cleanup();
  }
});
test("Apple lookup authorization error has precise read-only copy and does not disable known offers", async () => {
  const status = vi.fn(() =>
    Response.json({ code: "STORE_APPLE_TRANSACTION_LOOKUP_UNAUTHORIZED" }, { status: 503 }),
  );
  const ui = await renderAccount(undefined, accountReply(freePlan), status);
  try {
    expect(status).toHaveBeenCalledTimes(1);
    expect(ui.container.textContent).toContain(
      "The App Store can’t verify subscription status right now",
    );
    expect(ui.container.textContent).toContain("STORE_APPLE_TRANSACTION_LOOKUP_UNAUTHORIZED");
    expect(ui.find("Retry")?.disabled).toBe(false);
    expect(ui.find("Subscribe —")?.disabled).toBe(false);
    expect(ui.container.textContent).not.toContain("couldn’t confirm");
    await ui.click("Subscribe —");
    expect(store.buy).toHaveBeenCalledOnce();
  } finally {
    await ui.cleanup();
  }
});
const offerText = (ui: Ui, tier: "premium" | "ai") =>
  ui.container.querySelector(`[data-testid="account-subscription-offer-${tier}"]`)?.textContent;
const buyButton = (ui: Ui) =>
  ui.container.querySelector<HTMLButtonElement>('[data-testid="account-subscription-buy"]');

test("a Pro subscriber sees Pro as the current plan and is offered only the AI upgrade", async () => {
  const ui = await renderAccount(undefined, accountReply(held("premium")));
  try {
    expect(offerText(ui, "premium")).toBe("Current plan");
    expect(ui.find("Choose Amble Premium")).toBeUndefined();
    expect(buyButton(ui)?.textContent).toBe("Upgrade — $99.99 / month");
    expect(buyButton(ui)?.disabled).toBe(false);
  } finally {
    await ui.cleanup();
  }
});

test("an Amble Pro subscriber cannot start any purchase; Pro is included in the plan", async () => {
  const ui = await renderAccount(undefined, accountReply(held("ai")));
  try {
    expect(offerText(ui, "ai")).toBe("Current plan");
    expect(offerText(ui, "premium")).toBe("Included in your plan");
    expect(buyButton(ui)).toBeNull();
    expect(ui.find("Choose")).toBeUndefined();
    expect(ui.find("Manage or cancel in the App Store")?.disabled).toBe(false);
    expect(ui.find("Restore purchases")?.disabled).toBe(false);
    expect(ui.requests.some((body) => body.action === "prepare")).toBe(false);
  } finally {
    await ui.cleanup();
  }
});

test("a plan with cancelled renewal still shows as current until the period ends", async () => {
  const ui = await renderAccount(undefined, accountReply(held("ai", true)));
  try {
    expect(offerText(ui, "ai")).toBe("Current plan — renewal cancelled, active until 1 Jan 2027");
    expect(buyButton(ui)).toBeNull();
  } finally {
    await ui.cleanup();
  }
});

test("a plan bought on the web is managed there and offers no store purchase", async () => {
  const ui = await renderAccount(undefined, accountReply(held("premium", false, "stripe")));
  try {
    expect(offerText(ui, "premium")).toBe("Current plan");
    expect(offerText(ui, "ai")).toBe("Your plan is managed through web billing. Change it there.");
    expect(buyButton(ui)).toBeNull();
    expect(ui.find("Choose")).toBeUndefined();
  } finally {
    await ui.cleanup();
  }
});

test("an unreadable or absent plan offers no purchase and says so", async () => {
  for (const reply of [accountReply(), accountReply(null), accountReply({ tier: "gold" })]) {
    forgetLastKnown();
    accountBridge.token.mockResolvedValue("test-access");
    accountBridge.listeners.clear();
    const ui = await renderAccount(undefined, reply);
    try {
      expect(offerText(ui, "premium")).toContain("Couldn’t check your plan");
      expect(buyButton(ui)).toBeNull();
      expect(ui.find("Choose")).toBeUndefined();
      expect(ui.find("Refresh subscription status")?.disabled).toBe(false);
    } finally {
      await ui.cleanup();
    }
  }
});

test("the status reply updates the plan labels without a second account read", async () => {
  let current: unknown = null;
  const ui = await renderAccount(undefined, accountReply(held("premium")), () =>
    Response.json({
      scope: "account",
      status: "free",
      ...(current ? { entitlement: current } : {}),
    }),
  );
  try {
    expect(offerText(ui, "premium")).toBe("Current plan");
    current = held("ai");
    await ui.click("Refresh subscription status");
    expect(offerText(ui, "ai")).toBe("Current plan");
    expect(offerText(ui, "premium")).toBe("Included in your plan");
    expect(buyButton(ui)).toBeNull();
    expect(ui.requests.filter((body) => body.action === "account")).toHaveLength(1);
  } finally {
    await ui.cleanup();
  }
});

test("a server refusal of a repeat purchase names it, buys nothing and re-reads the plan", async () => {
  // The device still believes the account is free; the server already knows better.
  let refused = false;
  let statusReadsAfterRefusal = 0;
  const ui = await renderAccount(
    () => {
      refused = true;
      return Response.json({ code: "STORE_ALREADY_SUBSCRIBED" }, { status: 409 });
    },
    accountReply(freePlan),
    () => {
      if (!refused) return Response.json({ scope: "account", status: "free" });
      statusReadsAfterRefusal++;
      return Response.json({
        scope: "account",
        status: "active",
        verified: true,
        entitlement: held("premium"),
      });
    },
  );
  try {
    await ui.click("Subscribe —");
    await act(async () => undefined);
    expect(store.buy).not.toHaveBeenCalled();
    expect(statusReadsAfterRefusal).toBeGreaterThan(0);
    expect(offerText(ui, "premium")).toBe("Current plan");
    expect(buyButton(ui)?.textContent).toBe("Upgrade — $99.99 / month");
  } finally {
    await ui.cleanup();
  }
});

test("an upgrade over the held plan is prepared by the server for the AI tier only", async () => {
  const ui = await renderAccount(
    () => Response.json({ bindingId: "binding", productId: "monthly-ai" }),
    accountReply(held("premium")),
  );
  try {
    await ui.click("Upgrade —");
    const prepare = ui.requests.find((body) => body.action === "prepare");
    expect(prepare).toMatchObject({ action: "prepare", tier: "ai", store: "apple" });
    expect(store.buy).toHaveBeenCalledWith("monthly-ai", "binding", expect.anything());
  } finally {
    await ui.cleanup();
  }
});

test("revisiting the card paints the last-known plan at once and offers nothing until it is re-read", async () => {
  const first = await renderAccount(undefined, accountReply(held("premium")));
  expect(offerText(first, "premium")).toBe("Current plan");
  await first.cleanup();
  let release!: (value: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    release = resolve;
  });
  const second = await renderAccount(undefined, () => pending);
  try {
    expect(second.container.textContent).not.toContain("Loading subscriptions…");
    expect(offerText(second, "premium")).toBe("Current plan");
    expect(offerText(second, "ai")).toBe("Checking your plan…");
    expect(buyButton(second)).toBeNull();
    await act(async () => release(accountReply(held("ai"))()));
    await act(async () => undefined);
    expect(offerText(second, "ai")).toBe("Current plan");
    expect(offerText(second, "premium")).toBe("Included in your plan");
  } finally {
    await second.cleanup();
  }
});

test("while the catalog loads the plans are already on screen and none can be bought", async () => {
  const pending = new Promise<Response>(() => undefined);
  const ui = await renderAccount(undefined, () => pending);
  try {
    expect(ui.container.textContent).toContain("Loading subscriptions…");
    expect(ui.container.textContent).toContain("Amble Premium");
    expect(ui.container.textContent).toContain("Amble Pro");
    expect(ui.container.textContent).toContain("Checking your plan…");
    expect(buyButton(ui)).toBeNull();
    expect(ui.find("Choose")).toBeUndefined();
  } finally {
    await ui.cleanup();
  }
});

test("the account status read does not wait for the store product lookup", async () => {
  store.product.mockImplementation(() => new Promise(() => undefined));
  const ui = await renderAccount(undefined, accountReply(held("premium")));
  try {
    expect(store.product).toHaveBeenCalled();
    expect(ui.requests.some((body) => body.action === "status")).toBe(true);
  } finally {
    await ui.cleanup();
  }
});

test("the plan cards paint while the account status read is still pending", async () => {
  accountBridge.request.mockReturnValueOnce(new Promise(() => undefined));
  const ui = await renderAccount();
  try {
    expect(ui.container.textContent).toContain("Checking subscription status");
    expect(ui.container.textContent).toContain("Amble Premium");
    expect(ui.container.textContent).toContain("Amble Pro");
    expect(buyButton(ui)).toBeNull();
  } finally {
    await ui.cleanup();
  }
});

test("tapping Subscribe reuses the warmed binding without another network prepare", async () => {
  const ui = await renderAccount();
  try {
    await act(async () => undefined);
    expect(ui.requests.filter((body) => body.action === "prepare")).toHaveLength(2);
    await ui.click("Subscribe");
    expect(store.buy).toHaveBeenCalledWith("monthly", "binding", expect.anything());
    expect(ui.requests.filter((body) => body.action === "prepare")).toHaveLength(2);
  } finally {
    await ui.cleanup();
  }
});
