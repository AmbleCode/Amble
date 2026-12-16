import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Theme } from "@/styles/theme";
import { AccountUsageSection } from "./section";
import { freeUsageFixture, usageFixture } from "./fixtures";
import { RetainedPanelActivity } from "@/components/retained-panel";
const fixture = vi.hoisted(() => ({ mode: "light", textScale: 1 }));
vi.mock("@getpaseo/highlight", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  darkHighlightColors: {},
  lightHighlightColors: {},
}));
vi.mock("lucide-react-native", async () => await import("lucide-react"));
vi.mock("@/features/account-billing/account", async () => ({
  ...(await import("../../../../test-stubs/account")),
  getAccountSessionGeneration: () => 1,
}));
vi.mock("./transport", () => ({ readAccountUsage: vi.fn() }));
vi.mock("@/usage", async () => ({ UsageMeter: (await import("@/usage/meter")).UsageMeter }));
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
      create: (styles: Styles | ((theme: Theme) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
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
let client: QueryClient;
afterEach(async () => {
  if (root) await act(async () => root.unmount());
  container?.remove();
  client?.clear();
  vi.unstubAllGlobals();
});
function setup() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  container.style.cssText = "padding:20px;max-width:850px;box-sizing:border-box;margin:auto";
  document.body.append(container);
  root = createRoot(container);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
}
async function render(props: React.ComponentProps<typeof AccountUsageSection>, active = true) {
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <RetainedPanelActivity active={active}>
          <AccountUsageSection {...props} />
        </RetainedPanelActivity>
      </QueryClientProvider>,
    ),
  );
}

function barGeometry(id: string) {
  const progress = container.querySelector(
    `[data-testid="account-usage-${id}"] [role="progressbar"]`,
  )!;
  const track = progress.firstElementChild!;
  const fill = track.firstElementChild!;
  return { progress, track: track.getBoundingClientRect(), fill: fill.getBoundingClientRect() };
}
test.each([
  { width: 1100, mode: "light", textScale: 1 },
  { width: 390, mode: "dark", textScale: 1.3 },
  { width: 320, mode: "light", textScale: 1.3 },
])("real themed hosted meters fit at $width px", async ({ width, mode, textScale }) => {
  Object.assign(fixture, { mode, textScale });
  await page.viewport(width, 1200);
  setup();
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  document.body.style.margin = "0";
  document.body.style.background = (mode === "dark" ? darkTheme : lightTheme).colors.background;
  const report = usageFixture();
  const reader = vi.fn(async () => report);
  await render({ accountIdentity: report.userId, reader, onProviderUsage: vi.fn() });
  await expect.element(page.getByText("85% used", { exact: true })).toBeVisible();
  expect(container.textContent).toContain("Relay requests");
  expect(container.textContent).toContain("1.25 GB / 5 GB");
  await expect.element(page.getByText("Video fallback", { exact: true })).toBeVisible();
  expect(container.textContent).not.toContain("Estimated");
  // The hosted Amble AI meter (40% used, 15% pending, resets Oct 20) was removed on 2026-11-17 and is never shown.
  expect(container.textContent).not.toContain("40% used");
  expect(container.textContent).not.toContain("Oct 20");
  expect(container.textContent).toContain("Nov 1");
  expect(container.textContent).not.toContain("$");
  expect(container.textContent).not.toContain("per recording");
  expect(container.textContent).not.toContain("bill separately");
  expect(container.textContent).not.toContain("Shared across");
  expect(container.querySelectorAll('[role="progressbar"]')).toHaveLength(3);
  expect(container.textContent).not.toContain("Voice");
  for (const meter of report.meters.filter((item) => item.id !== "ai" && item.id !== "voice")) {
    const bar = barGeometry(meter.id);
    expect(bar.track.height).toBeGreaterThanOrEqual(12);
    expect(bar.track.width).toBeGreaterThan(200);
    expect(bar.fill.width / bar.track.width).toBeCloseTo(meter.used! / meter.limit!, 2);
    expect(bar.progress.getAttribute("aria-valuenow")).toBe(
      String(Math.round((100 * meter.used!) / meter.limit!)),
    );
  }
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  // Keep the checked width and capture the entire scrollable column.
  await page.viewport(width, 2000);
  await page.screenshot({
    element: container,
    path: `../../../../../../../output/free-account-usage-20261022/hosted-usage-concise-${width}.png`,
  });
});
test("manual refresh keeps last-known values on failure and sign-out removes them", async () => {
  setup();
  const report = usageFixture();
  const reader = vi.fn(async () => report);
  await render({ accountIdentity: report.userId, reader });
  await expect.element(page.getByText("85% used", { exact: true })).toBeVisible();
  reader.mockRejectedValue(new Error("ACCOUNT_REQUEST_FAILED"));
  await page.getByRole("button", { name: "Refresh account usage", exact: true }).click();
  await expect.element(page.getByText(/Refresh failed/)).toBeVisible();
  expect(container.textContent).toContain("85% used");
  expect(container.textContent).toContain("Last known");
  await page.screenshot({
    element: container,
    path: "../../../../../../../output/free-account-usage-20261022/hosted-usage-concise-stale.png",
  });
  await render({ accountIdentity: null, reader });
  expect(container.textContent).toBe("");
});
test("unavailable and not-included are distinct from reported zero", async () => {
  setup();
  const report = usageFixture();
  report.meters[0] = { ...report.meters[0], used: 0, limit: 1e9, remaining: 1e9 };
  report.meters[2] = { ...report.meters[2], state: "unavailable", used: null, remaining: null };
  report.remoteViewingMonthly = {
    id: "remote-viewing",
    state: "not-included",
    used: null,
    limit: 0,
    remaining: null,
    held: 0,
    period: "utc-month",
    resetAt: "2026-11-01T00:00:00Z",
    estimated: false,
  };
  await render({ accountIdentity: report.userId, reader: async () => report });
  await expect.element(page.getByText("0% used", { exact: true })).toBeVisible();
  expect(container.textContent).toContain("Unavailable");
  expect(container.textContent).toContain("Not included: Remote viewing.");
  expect(container.querySelectorAll('[role="progressbar"]')).toHaveLength(2);
  const emptyBar = barGeometry("relay");
  expect(emptyBar.track.width).toBeGreaterThan(0);
  expect(emptyBar.fill.width).toBe(0);
  expect(emptyBar.progress.getAttribute("aria-valuenow")).toBe("0");
  await page.screenshot({
    element: container,
    path: "../../../../../../../output/free-account-usage-20261022/hosted-usage-concise-unavailable.png",
  });
});

test("exhausted and over-limit bars fill the allowance while retaining actual usage", async () => {
  setup();
  const report = usageFixture();
  report.meters[0] = { ...report.meters[0], used: 5e9, remaining: 0 };
  report.meters[2] = { ...report.meters[2], used: 125e9, remaining: 0 };
  await render({ accountIdentity: report.userId, reader: async () => report });
  await expect.element(page.getByText("125% used", { exact: true })).toBeVisible();
  expect(container.textContent).toContain("125 GB / 100 GB");
  for (const id of ["relay", "video"]) {
    const bar = barGeometry(id);
    expect(bar.fill.width / bar.track.width).toBeCloseTo(1, 3);
    expect(bar.progress.getAttribute("aria-valuenow")).toBe("100");
  }
});
test("a hidden panel does not read, late account-A data never appears under account B", async () => {
  setup();
  const report = usageFixture();
  let resolve!: (value: ReturnType<typeof usageFixture>) => void;
  const reader = vi.fn(
    () =>
      new Promise<ReturnType<typeof usageFixture>>((done) => {
        resolve = done;
      }),
  );
  await render({ accountIdentity: report.userId, reader }, false);
  expect(reader).not.toHaveBeenCalled();
  await render({ accountIdentity: report.userId, reader });
  await vi.waitFor(() => expect(reader).toHaveBeenCalledOnce());
  const resolveA = resolve;
  await render({ accountIdentity: "22222222-2222-4222-8222-222222222222", reader });
  await act(async () => resolveA(report));
  expect(container.textContent).not.toContain("1.25 GB");
});
test("authorization failure removes retained values", async () => {
  setup();
  const report = usageFixture();
  const reader = vi.fn(async () => report);
  await render({ accountIdentity: report.userId, reader });
  await expect.element(page.getByText("85% used", { exact: true })).toBeVisible();
  reader.mockRejectedValue(new Error("ACCOUNT_AUTH_REQUIRED"));
  await page.getByRole("button", { name: "Refresh account usage", exact: true }).click();
  await expect.element(page.getByText(/Sign in again/)).toBeVisible();
  expect(container.textContent).not.toContain("85% used");
});

test("partial telemetry failure marks the old meter, provider usage action remains reachable", async () => {
  await page.viewport(320, 740);
  setup();
  const report = usageFixture();
  const reader = vi.fn(async () => report);
  const onProviderUsage = vi.fn();
  await render({ accountIdentity: report.userId, reader, onProviderUsage });
  await expect.element(page.getByText("85% used", { exact: true })).toBeVisible();
  const partial = usageFixture();
  partial.fetchedAt = "2026-10-05T16:01:00Z";
  partial.meters[0] = { ...partial.meters[0], state: "unavailable", used: null, remaining: null };
  reader.mockResolvedValue(partial);
  await page.getByRole("button", { name: "Refresh account usage", exact: true }).click();
  await expect.element(page.getByText(/Last known:/)).toBeVisible();
  expect(container.textContent).toContain("1.25 GB / 5 GB");
  await page.getByRole("button", { name: "Provider usage", exact: true }).click();
  expect(onProviderUsage).toHaveBeenCalledOnce();
});

test("metering explanations and diagnostic codes remain available through the info icon", async () => {
  await page.viewport(1100, 1000);
  setup();
  const report = usageFixture();
  await render({ accountIdentity: report.userId, reader: async () => report });
  await expect.element(page.getByText("85% used", { exact: true })).toBeVisible();
  expect(container.textContent).not.toContain("per 20 messages");
  expect(container.textContent).not.toContain("ACCOUNT_REQUEST_FAILED");
  await page.getByTestId("account-usage-section-info").hover();
  await expect
    .element(page.getByText(/Relay requests count connections plus one unit per 20 messages/))
    .toBeVisible();
  expect(document.body.textContent).toContain("Claude and Codex bill separately");
  expect(document.body.textContent).toContain("ACCOUNT_REQUEST_FAILED");
});

test.each([
  { width: 1100, mode: "light", textScale: 1 },
  { width: 390, mode: "dark", textScale: 1.3 },
  { width: 320, mode: "light", textScale: 1.3 },
])(
  "Free shows relay, monthly app preview and not-included video/voice at $width px",
  async ({ width, mode, textScale }) => {
    Object.assign(fixture, { mode, textScale });
    await page.viewport(width, 1000);
    setup();
    const { darkTheme, lightTheme } = await import("@/styles/theme");
    document.body.style.background = (mode === "dark" ? darkTheme : lightTheme).colors.background;
    const report = freeUsageFixture();
    const onProviderUsage = vi.fn();
    await render({ accountIdentity: report.userId, reader: async () => report, onProviderUsage });
    await expect.element(page.getByText("Remote viewing", { exact: true })).toBeVisible();
    await expect.element(page.getByText("45 min left", { exact: true })).toBeVisible();
    expect(container.textContent).toContain("500 MB / 3 GB");
    expect(container.textContent).toContain("1,200 / 6,000");
    expect(container.textContent).toContain("15 min / 1 hr");
    expect(container.textContent).toContain("Not included: Video fallback.");
    expect(container.textContent).not.toMatch(/Amble AI/);
    expect(container.querySelectorAll('[role="progressbar"]')).toHaveLength(3);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await page.getByRole("button", { name: "Provider usage", exact: true }).click();
    expect(onProviderUsage).toHaveBeenCalledOnce();
    await page.screenshot({
      element: container,
      path: `../../../../../../../output/free-account-usage-20261022/free-${width}.png`,
    });
  },
);

test("Free refresh shows exhaustion, retains dated balances on failure and hides them after denial", async () => {
  setup();
  const report = freeUsageFixture();
  const reader = vi.fn(async () => report);
  await render({ accountIdentity: report.userId, reader });
  await expect.element(page.getByText("45 min left", { exact: true })).toBeVisible();
  reader.mockResolvedValue({
    ...report,
    remoteViewingMonthly: { ...report.remoteViewingMonthly!, used: 3600, remaining: 0 },
  });
  await page.getByRole("button", { name: "Refresh account usage", exact: true }).click();
  await expect.element(page.getByText("0 sec left", { exact: true })).toBeVisible();
  expect(barGeometry("remote-viewing").progress.getAttribute("aria-valuenow")).toBe("100");
  reader.mockRejectedValue(new Error("ACCOUNT_REQUEST_FAILED"));
  await page.getByRole("button", { name: "Refresh account usage", exact: true }).click();
  await expect.element(page.getByText(/Refresh failed/)).toBeVisible();
  expect(container.textContent).toContain("0 sec left");
  reader.mockRejectedValue(new Error("ACCOUNT_AUTH_REQUIRED"));
  await page.getByRole("button", { name: "Refresh account usage", exact: true }).click();
  await expect.element(page.getByText(/Sign in again/)).toBeVisible();
  expect(container.textContent).not.toContain("0 sec left");
});
