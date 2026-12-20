import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type {
  CloudWorkspaceCatalog,
  CloudWorkspaceList,
} from "@getpaseo/protocol/cloud-workspaces";
import { createCloudWorkspacesBridgeClient } from "@/features/cloud/cloud-workspaces";
import { i18n } from "@/i18n/i18next";
import { AmbleCloudSettingsPage } from ".";

const fixture = vi.hoisted(() => ({
  mode: "dark",
  scale: 1,
  desktop: false,
  bridge: null as unknown,
}));
vi.mock("@/desktop/electron/host", () => ({
  getElectronHost: () => (fixture.desktop || fixture.bridge ? { account: fixture.bridge } : null),
}));
vi.mock("@/features/cloud/cloud-workspaces/config", async (original) => ({
  ...(await original<typeof import("@/features/cloud/cloud-workspaces/config")>()),
  configuredCloudControlEndpoint: () => "https://cloud.example.test",
}));
vi.mock("@/features/account-billing/account", () => ({
  accountServiceConfiguration: () => null,
  isAccountSessionCurrent: () => true,
  pairAccountHostOffer: vi.fn(),
  getAccountBridge: () => fixture.bridge,
  getAccountAccessToken: async () => null,
  getAccountSessionGeneration: () => 0,
  subscribeAccountSession: () => () => {},
}));
// The page composes the account checkout owner through the subscriptions entry point. This
// fixture exercises its real hook, status projection and formatting, without that feature's
// unrelated membership screens.
vi.mock("@/features/account-billing/subscriptions", async () => ({
  ...(await import("@/features/account-billing/subscriptions/upgrade")),
  ...(await import("@/features/account-billing/subscriptions/billing-status")),
  ...(await import("@/features/account-billing/subscriptions/plans")),
}));
const routerPush = vi.hoisted(() => vi.fn());
vi.mock("expo-router", () => ({ useRouter: () => ({ push: routerPush }) }));
const addHost = vi.hoisted(() => vi.fn());
vi.mock("@/hosts/add-host", () => ({ useAddHost: () => addHost }));
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn(async () => true) }));
// Pairing and transfer have their own feature suites; this fixture never opens them.
vi.mock("@/hosts/add-host/internal/pair-link-modal", () => ({ PairLinkModal: () => null }));
vi.mock("@/features/cloud/cloud-workspaces/transfer-chooser", () => ({
  CloudTransferChooser: () => null,
}));
vi.mock("@/features/account-billing/account/session/index", () => ({
  getAccountBridge: () => null,
  getAccountAccessToken: async () => null,
  getAccountSessionGeneration: () => 0,
  subscribeAccountSession: () => () => {},
  isAccountSessionCurrent: () => true,
  captureAccountSessionScope: () => ({ isCurrent: () => true, release: () => {} }),
}));
vi.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }));
vi.mock("@getpaseo/highlight", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@getpaseo/highlight")>()),
  darkHighlightColors: {},
  lightHighlightColors: {},
}));
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet: nativeStyleSheet } = await import("react-native");
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => {
    const theme = fixture.mode === "dark" ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, value]) => [key, value * fixture.scale]),
      ) as typeof theme.fontSize,
    };
  };
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: window.innerWidth < 500 ? "xs" : "md" },
    }),
    UnistylesRuntime: { themeName: fixture.mode, setTheme: () => {} },
    StyleSheet: {
      ...nativeStyleSheet,
      absoluteFillObject: { position: "absolute", inset: 0 },
      create: (styles: Styles | ((theme: ReturnType<typeof current>) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: { uniProps?: (theme: ReturnType<typeof current>) => object } & Record<string, unknown>) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});

const catalog: CloudWorkspaceCatalog = {
  available: true,
  provider: "Test service",
  regions: [{ id: "test", label: "Test region" }],
  sizes: [{ id: "small", label: "Small", cpus: 2, memoryMiB: 4096, computeHourlyCents: 4 }],
  storageMonthlyCentsPerGiB: 15,
  currency: "USD",
  maxStorageGiB: 100,
  maxComputers: 1,
};
const list: CloudWorkspaceList = {
  computers: [],
  usage: {
    periodStart: "2026-10-01T00:00:00Z",
    periodEnd: "2026-11-01T00:00:00Z",
    computeSeconds: 0,
    storageBytes: 0,
    estimatedCostCents: null,
    reservedCents: 0,
    budgetCents: 2000,
    asOf: "2026-10-22T00:00:00Z",
  },
};

const runningComputer: CloudWorkspaceList["computers"][number] = {
  id: "cloud-one",
  name: "Amble Cloud",
  projectId: "home",
  revision: 1,
  status: "running",
  region: "test",
  sizeId: "small",
  storageGiB: 10,
  createdAt: "2026-10-22T00:00:00Z",
  updatedAt: "2026-10-22T00:00:00Z",
  lastActiveAt: null,
  activeTasks: 0,
  connectionReady: true,
  lastCheckpoint: null,
};

let root: Root | undefined;
let container: HTMLElement | undefined;
afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
  fixture.desktop = false;
  fixture.bridge = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function mount(
  client: React.ComponentProps<typeof AmbleCloudSettingsPage>["client"],
  width = 390,
) {
  // A signed-in account whose billing cannot be read keeps hosted controls (tier unknown).
  fixture.bridge ??= {
    request: async () => ({ phase: "connected", userId: "user-1" }),
    billing: async () => {
      throw new Error("BILLING_UNREACHABLE");
    },
  };
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.changeLanguage("en");
  await page.viewport(width, 844);
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const theme = fixture.mode === "dark" ? darkTheme : lightTheme;
  document.body.style.cssText = `margin:0;background:${theme.colors.surface0};color:${theme.colors.foreground}`;
  container = document.createElement("div");
  container.style.cssText = `max-width:720px;margin:auto;padding:${theme.spacing[4]}px;box-sizing:border-box`;
  document.body.append(container);
  root = createRoot(container);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root?.render(
      <QueryClientProvider client={queryClient}>
        <AmbleCloudSettingsPage client={client} />
      </QueryClientProvider>,
    ),
  );
}

test("a build without account services explains itself and offers no sign-in", async () => {
  fixture.bridge = { request: async () => ({ phase: "unconfigured", userId: null }) };
  await mount(null);
  await expect
    .element(page.getByText("Hosted Amble Cloud isn't available in this build", { exact: true }))
    .toBeVisible();
  expect(document.querySelector('[data-testid="amble-cloud-sign-in"]')).toBeNull();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
});

for (const mode of ["dark", "light"]) {
  for (const width of [390, 1200]) {
    test(`truthful unconfigured cloud page at ${width}px in ${mode}`, async () => {
      fixture.mode = mode;
      fixture.scale = width === 390 ? 1.3 : 1;
      await mount(null, width);
      await expect
        .element(page.getByText("Amble Cloud can't be added right now", { exact: true }))
        .toBeVisible();
      await expect
        .element(page.getByText("Cloud Computers unavailable", { exact: true }))
        .toBeVisible();
      expect(document.body.textContent).not.toContain("coming soon");
      expect(document.querySelector('[data-testid="amble-cloud-subscription"] button')).toBeNull();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: `../../../../../../../output/cloud-account-entry-20261022/cloud-${mode}-${width}.png`,
      });
    });
  }
}

test("cloud page composes the existing create draft and unavailable cost reporting", async () => {
  fixture.mode = "dark";
  fixture.scale = 1;
  const request = vi.fn(async (input: { action: string }) =>
    input.action === "catalog" ? catalog : list,
  );
  const client = createCloudWorkspacesBridgeClient({ request });
  await mount(client);
  await expect
    .element(
      page.getByText(
        "Create a cloud computer that your phone can use when this computer is off. Sign in to the same account on your phone to use it there.",
        {
          exact: true,
        },
      ),
    )
    .toBeVisible();
  await expect.element(page.getByTestId("cloud-run-switch")).toBeVisible();
  await page.getByRole("button", { name: "Usage and spending", exact: true }).click();
  await expect.element(page.getByText("Cost reporting unavailable", { exact: true })).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Add cloud computer", exact: true }))
    .toBeVisible();
  expect(request.mock.calls.map(([input]) => input.action).sort()).toEqual([
    "catalog",
    "environments",
    "github",
    "list",
  ]);
});

test("an older desktop bridge cannot bypass Web Access using the direct Cloud service", async () => {
  fixture.desktop = true;
  await mount(undefined);
  await expect
    .element(page.getByText("Cloud Computers unavailable", { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Add cloud computer", exact: true }))
    .not.toBeInTheDocument();
});

for (const mode of ["dark", "light"]) {
  for (const width of [390, 1200]) {
    test(`Web Access requirement and recovery at ${width}px in ${mode}`, async () => {
      fixture.mode = mode;
      fixture.scale = width === 390 ? 1.3 : 1;
      let enabled = false;
      const request = vi.fn(async (input: { action: string }) => {
        if (!enabled) throw new Error("WEB_ACCESS_UNAVAILABLE");
        return input.action === "catalog" ? catalog : list;
      });
      await mount(createCloudWorkspacesBridgeClient({ request }), width);
      await expect.element(page.getByTestId("cloud-web-access-required")).toBeVisible();
      await expect
        .element(page.getByRole("button", { name: "Add cloud computer", exact: true }))
        .not.toBeInTheDocument();
      expect(document.body.textContent).toContain(
        "On this computer, open Settings > Computer > Permissions",
      );
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: `../../../../../../../output/cloud-web-access-20261022/blocked-${mode}-${width}.png`,
      });
      await page.getByRole("button", { name: "Check Web Access", exact: true }).click();
      await expect.element(page.getByTestId("cloud-web-access-required")).toBeVisible();
      enabled = true;
      await page.getByRole("button", { name: "Check Web Access", exact: true }).click();
      await expect
        .element(
          page.getByText(
            "Create a cloud computer that your phone can use when this computer is off. Sign in to the same account on your phone to use it there.",
            { exact: true },
          ),
        )
        .toBeVisible();
      await expect.element(page.getByTestId("cloud-web-access-required")).not.toBeInTheDocument();
      expect(
        request.mock.calls.every(([input]) =>
          ["catalog", "list", "environments", "github"].includes(input.action),
        ),
      ).toBe(true);
    });
  }
}

test("bring your own cloud names the steps and opens Add computer, independent of Cloud", async () => {
  addHost.mockClear();
  await mount(null);
  await expect.element(page.getByText("Bring your own cloud", { exact: true })).toBeVisible();
  await expect
    .element(page.getByText("No cloud subscription required.", { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByText("npm install -g @amblecode/cli", { exact: true }))
    .toBeVisible();
  await expect.element(page.getByText("amble onboard --relay", { exact: true })).toBeVisible();
  await expect
    .element(
      page.getByText('amble daemon pair --full-host --relay --device-name "My computer"', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect.element(page.getByText("full-host access", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Connect a server", exact: true }).click();
  expect(addHost).toHaveBeenCalledTimes(1);
});

test("bring your own cloud stays available when Web Access blocks managed Cloud", async () => {
  const client = createCloudWorkspacesBridgeClient({
    request: async () => {
      throw new Error("WEB_ACCESS_UNAVAILABLE");
    },
  });
  await mount(client);
  await expect.element(page.getByTestId("cloud-web-access-required")).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Connect a server", exact: true }))
    .toBeVisible();
});

test("Web Access blocking hides Cloud controls and restores them", async () => {
  let enabled = true;
  const client = createCloudWorkspacesBridgeClient({
    request: async (input) => {
      if (!enabled) throw new Error("WEB_ACCESS_UNAVAILABLE");
      return input.action === "catalog" ? catalog : { ...list, computers: [runningComputer] };
    },
  });
  await mount(client);
  await expect.element(page.getByTestId("cloud-run-switch")).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Add cloud computer", exact: true }))
    .toBeVisible();
  enabled = false;
  await page.getByRole("button", { name: "Refresh cloud computers", exact: true }).click();
  await expect.element(page.getByTestId("cloud-web-access-required")).toBeVisible();
  enabled = true;
  await page.getByRole("button", { name: "Check Web Access", exact: true }).click();
  await expect.element(page.getByTestId("cloud-run-switch")).toBeVisible();
  await expect.element(page.getByTestId("cloud-web-access-required")).not.toBeInTheDocument();
});

test.each(["CLOUD_AUTH_REQUIRED", "CLOUD_ACCESS_DENIED"])(
  "cloud page preserves %s denial",
  async (code) => {
    const client = createCloudWorkspacesBridgeClient({
      request: async () => ({
        error: { code, message: "Account access refused", retryable: false },
      }),
    });
    await mount(client);
    // The page has more than one alert; the denial is the one that carries its code.
    await expect.element(page.getByRole("alert").filter({ hasText: code })).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Add cloud computer", exact: true }))
      .not.toBeInTheDocument();
  },
);

interface CloudReply {
  state: "none" | "active" | "ending" | "included" | "unavailable";
  source: "ai" | "pro" | "addon" | null;
  monthlyAmountCents: number | null;
  paidUntil: string | null;
  cancelAtPeriodEnd: boolean;
  overlap: boolean;
}
const noCloud: CloudReply = {
  state: "none",
  source: null,
  monthlyAmountCents: 1500,
  paidUntil: null,
  cancelAtPeriodEnd: false,
  overlap: false,
};
function billingStatus(cloud: CloudReply | null, extra: Record<string, unknown> = {}) {
  return {
    enabled: true,
    status: "free",
    interval: null,
    tier: "free",
    monthlyAmounts: { premium: 1500, ai: 5000 },
    aiAvailable: true,
    aiTier: true,
    paidUntil: null,
    cancelAtPeriodEnd: false,
    upgrade: null,
    referral: null,
    message: null,
    code: null,
    cloud,
    ...extra,
  };
}
function installBridge(
  billing: (input: { action: string; tier?: string }) => unknown,
  phase: "connected" | "signed-out" = "connected",
) {
  const calls: { action: string; interval?: string; tier?: string }[] = [];
  fixture.bridge = {
    request: async () => ({ phase, userId: phase === "connected" ? "user-1" : undefined }),
    billing: async (input: { action: string; tier?: string }) => {
      calls.push(input);
      return billing(input);
    },
  };
  return calls;
}
const checkoutCalls = (calls: { action: string }[]) =>
  calls.filter((call) => call.action === "checkout");

test("a Free account is told Cloud is included with Pro and gets one upgrade action, never an add-on price", async () => {
  fixture.mode = "dark";
  fixture.scale = 1;
  let release: (() => void) | undefined;
  const calls = installBridge(async (input) => {
    if (input.action === "checkout") {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    }
    return billingStatus(noCloud);
  });
  await mount(null, 1200);
  const upgradeToPro = page.getByRole("button", { name: "Upgrade to Amble Pro", exact: true });
  await expect.element(upgradeToPro).toBeVisible();
  expect(document.body.textContent).toContain("100 running hours");
  expect(document.body.textContent).toContain("Amble Cloud is included with Amble Pro and above.");
  // The legacy add-on price the server may still report is never offered.
  expect(document.body.textContent).not.toContain("Add Amble Cloud");
  expect(document.body.textContent).not.toContain("$15");
  await upgradeToPro.click();
  // Pending feedback replaces the label and a second tap cannot open a second checkout.
  await expect.element(page.getByRole("button", { name: "Opening…", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Opening…", exact: true }).click({ force: true });
  expect(checkoutCalls(calls)).toEqual([{ action: "checkout", interval: "month", tier: "ai" }]);
  await act(async () => release?.());
  await expect.element(page.getByText(/Finish payment in the checkout window/)).toBeVisible();
});

test("a Premium account upgrades to Pro in place and is never offered a Cloud purchase", async () => {
  fixture.mode = "dark";
  const calls = installBridge(() => billingStatus(noCloud, { tier: "premium", status: "active" }));
  await mount(null, 1200);
  await page.getByRole("button", { name: "Upgrade to Amble Pro", exact: true }).click();
  await vi.waitFor(() => expect(calls.some((call) => call.action === "upgrade")).toBe(true));
  expect(calls.filter((call) => call.action === "upgrade")).toEqual([
    { action: "upgrade", tier: "ai" },
  ]);
  expect(checkoutCalls(calls)).toEqual([]);
});

test("Amble Pro accounts see Included in Amble Pro and no purchase, only a manage route for an old add-on", async () => {
  fixture.mode = "dark";
  const ai = { ...noCloud, state: "included" as const, source: "ai" as const };
  const calls = installBridge(() => billingStatus(ai, { tier: "ai", status: "active" }));
  await mount(null, 1200);
  await expect.element(page.getByText("Included in Amble Pro", { exact: true })).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: /Upgrade to Amble Pro/ }))
    .not.toBeInTheDocument();
  await expect
    .element(page.getByRole("button", { name: "Manage subscription", exact: true }))
    .not.toBeInTheDocument();
  expect(checkoutCalls(calls)).toEqual([]);
});

test("an overlapping add-on says it stops renewing and keeps a manage route", async () => {
  fixture.mode = "dark";
  const overlap = {
    ...noCloud,
    state: "included" as const,
    source: "ai" as const,
    paidUntil: "2026-12-05T00:00:00.000Z",
    overlap: true,
  };
  installBridge(() => billingStatus(overlap, { tier: "ai", status: "active" }));
  await mount(null, 1200);
  await expect.element(page.getByText("Included in Amble Pro", { exact: true })).toBeVisible();
  expect(document.body.textContent).toContain("stops renewing and stays active until 5 Dec 2026");
  await expect
    .element(page.getByRole("button", { name: "Manage subscription", exact: true }))
    .toBeVisible();
});

test("an active add-on shows its renewal and opens the billing portal to manage it", async () => {
  fixture.mode = "light";
  const active = {
    ...noCloud,
    state: "active" as const,
    source: "addon" as const,
    paidUntil: "2026-11-21T00:00:00.000Z",
  };
  const calls = installBridge(() => billingStatus(active, { tier: "premium", status: "active" }));
  await mount(null, 390);
  await expect.element(page.getByText("Amble Cloud is active", { exact: true })).toBeVisible();
  expect(document.body.textContent).toContain("Renews 21 Nov 2026");
  await page.getByRole("button", { name: "Manage subscription", exact: true }).click();
  await vi.waitFor(() => expect(calls.some((call) => call.action === "portal")).toBe(true));
  expect(checkoutCalls(calls)).toEqual([]);
});

test("a cancelled add-on names the date access ends and that computers are kept", async () => {
  fixture.mode = "dark";
  const ending = {
    ...noCloud,
    state: "ending" as const,
    source: "addon" as const,
    paidUntil: "2026-11-21T00:00:00.000Z",
    cancelAtPeriodEnd: true,
  };
  installBridge(() => billingStatus(ending, { tier: "free", status: "active" }));
  await mount(null, 1200);
  await expect
    .element(page.getByText("Amble Cloud ends 21 Nov 2026", { exact: true }))
    .toBeVisible();
  expect(document.body.textContent).toContain("your cloud computers and data are kept");
});

test("an unreadable billing status is unavailable, never an assumed plan", async () => {
  fixture.mode = "dark";
  installBridge(() => billingStatus(noCloud, { enabled: false }));
  await mount(null, 1200);
  await expect
    .element(page.getByText("Amble Cloud can't be added right now", { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: /Upgrade to Amble Pro/ }))
    .not.toBeInTheDocument();
});

test("a server refusal is shown on the row and nothing opens", async () => {
  fixture.mode = "dark";
  installBridge((input) =>
    input.action === "checkout"
      ? billingStatus(noCloud, { code: "BILLING_CLOUD_INCLUDED" })
      : billingStatus(noCloud),
  );
  await mount(null, 1200);
  await page.getByRole("button", { name: "Upgrade to Amble Pro", exact: true }).click();
  await expect
    .element(page.getByText("already included in your Amble Pro plan", { exact: false }))
    .toBeVisible();
  await expect
    .element(page.getByText(/Finish payment in the checkout window/))
    .not.toBeInTheDocument();
});

test("signed out keeps bring your own cloud and omits every hosted account control", async () => {
  fixture.mode = "dark";
  routerPush.mockClear();
  const calls = installBridge(() => billingStatus(noCloud), "signed-out");
  await mount(null, 1200);
  await expect.element(page.getByTestId("amble-cloud-signed-out-hosted")).toBeVisible();
  await expect.element(page.getByText("Bring your own cloud", { exact: true })).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Connect a server", exact: true }))
    .toBeVisible();
  // Hosted items are omitted, not disabled.
  for (const id of ["amble-cloud-upgrade", "amble-cloud-signed-out", "amble-cloud-loading"]) {
    expect(document.querySelector(`[data-testid="${id}"]`)).toBeNull();
  }
  expect(document.body.textContent).not.toContain("Cloud instances");
  expect(document.body.textContent).not.toContain("Cloud subscription");
  await expect
    .element(page.getByRole("button", { name: /Upgrade to Amble Pro/ }))
    .not.toBeInTheDocument();
  await page.getByTestId("amble-cloud-sign-in").click();
  expect(routerPush).toHaveBeenCalledTimes(1);
  expect(checkoutCalls(calls)).toEqual([]);
});

test("signed in with Cloud shows hosted controls and no signed-out note", async () => {
  const cloudActive = {
    ...noCloud,
    state: "active" as const,
    source: "addon" as const,
    paidUntil: "2026-11-21T00:00:00.000Z",
  };
  installBridge(() => billingStatus(cloudActive, { tier: "premium", status: "active" }));
  await mount(null, 1200);
  await expect.element(page.getByTestId("amble-cloud-signed-out-hosted")).not.toBeInTheDocument();
  await expect
    .element(page.getByRole("button", { name: "Connect a server", exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Manage subscription", exact: true }))
    .toBeVisible();
});

const step = (name: string) =>
  document.querySelector(`[data-testid="amble-cloud-step-${name}"]`)?.textContent ?? "";
const included = { ...noCloud, state: "included" as const, source: "ai" as const };
const proBilling = () => billingStatus(included, { tier: "ai", status: "active" });
const cloudClient = (computers: CloudWorkspaceList["computers"]) =>
  createCloudWorkspacesBridgeClient({
    request: async (input) => {
      if (input.action === "catalog") return catalog;
      if (input.action === "github") return { installations: [] };
      if (input.action === "environments") return { environments: [] };
      return { ...list, computers };
    },
  });

test("the turn-on step marks the plan done only when billing confirmed it", async () => {
  installBridge(proBilling);
  await mount(cloudClient([]), 1200);
  await expect.element(page.getByTestId("cloud-run-switch")).toBeVisible();
  await vi.waitFor(() => expect(step("plan")).toContain("Amble Pro plan"));
  await vi.waitFor(() => expect(step("plan")).not.toContain("included with Amble Pro"));
  expect(step("sign-in")).not.toContain("belongs to your Amble account");
  await act(async () => root?.unmount());
  container?.remove();
  fixture.bridge = null;
  // Billing unreadable: the controls stay, but nothing claims a plan.
  await mount(cloudClient([]), 1200);
  await expect.element(page.getByTestId("cloud-run-switch")).toBeVisible();
  await vi.waitFor(() => expect(step("plan")).toContain("included with Amble Pro"));
});

test("a Business account is told its plan has no Cloud, not that billing failed", async () => {
  installBridge(() => billingStatus(noCloud, { tier: "business", status: "active" }));
  await mount(null, 1200);
  await expect.element(page.getByTestId("amble-cloud-not-in-plan")).toBeVisible();
  expect(document.querySelector('[data-testid="amble-cloud-unavailable"]')).toBeNull();
});

// What a person sees at each point of the setup, at phone and desktop width in both themes.
const SETUP_STATES = {
  "signed-out": () => {
    installBridge(() => billingStatus(noCloud), "signed-out");
    return null;
  },
  plan: () => {
    installBridge(() => billingStatus(noCloud));
    return null;
  },
  "turn-on": () => {
    installBridge(proBilling);
    return cloudClient([]);
  },
  running: () => {
    installBridge(proBilling);
    return cloudClient([runningComputer]);
  },
};
const SETTLED = {
  "signed-out": "amble-cloud-sign-in",
  plan: "amble-cloud-upgrade-pro",
  "turn-on": "cloud-run-switch",
  running: "amble-cloud-included",
};
for (const name of ["signed-out", "plan", "turn-on", "running"] as const) {
  for (const mode of ["dark", "light"]) {
    for (const width of [390, 1200]) {
      test(`hosted setup: ${name} fits ${width}px in ${mode}`, async () => {
        fixture.mode = mode;
        fixture.scale = width === 390 ? 1.2 : 1;
        await mount(SETUP_STATES[name](), width);
        await expect.element(page.getByTestId(SETTLED[name])).toBeVisible();
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
        await page.screenshot({
          path: `.vitest-screenshots/amble-cloud-setup/${name}-${mode}-${width}.png`,
          fullPage: true,
        });
      });
    }
  }
}
