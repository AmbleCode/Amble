import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { i18n } from "@/i18n/i18next";
import type { Theme } from "@/styles/theme";
import { cloudMeterFixture } from "./fixtures";
import { CloudUsageSection, type CloudUsageSectionProps } from "./section";

const fixture = vi.hoisted(() => ({ mode: "light" }));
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
vi.mock("./read", () => ({ readCloudUsage: vi.fn() }));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? darkTheme : lightTheme);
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

const account = "11111111-1111-4111-8111-111111111111";
let root: Root;
let container: HTMLDivElement;
let client: QueryClient;

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  client.clear();
  vi.unstubAllGlobals();
});

async function render(props: Partial<CloudUsageSectionProps>, width = 850) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  container = document.createElement("div");
  container.style.cssText = `width:${width}px;padding:16px;box-sizing:border-box`;
  container.style.backgroundColor = fixture.mode === "dark" ? "#171717" : "#ffffff";
  document.body.append(container);
  root = createRoot(container);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <CloudUsageSection
          account="signed-in"
          accountIdentity={account}
          coverage="included"
          onOpenCloud={vi.fn()}
          reader={async () => cloudMeterFixture()}
          {...props}
        />
      </QueryClientProvider>,
    ),
  );
}

const text = () => container.textContent ?? "";
const shows = async (copy: string) => expect.poll(text).toContain(copy);
const failing = (code: string) => async () => {
  throw Object.assign(new Error(code), { code });
};

test.each([
  { width: 1100, mode: "light" },
  { width: 390, mode: "dark" },
  { width: 320, mode: "light" },
])("shows metered hours and storage against the allowance at $width px", async (view) => {
  fixture.mode = view.mode;
  await i18n.changeLanguage("en");
  await render({}, view.width);
  await shows("12.5 of 100 hr included");
  await shows("12% used");
  await shows("10 of 10 GiB");
  await shows("Last 31 days");
  await shows("no fixed reset date");
  await shows("computer running now");
  expect(text()).not.toMatch(/Resets|Renews|\$/);
  const bar = container.querySelector('[role="progressbar"]')!;
  expect(bar.getAttribute("aria-valuenow")).toBe("12");
  expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
  await page.screenshot({
    element: container,
    path: `../../../../../../../output/billing-cloud-usage-20261208/usage-${view.width}-${view.mode}.png`,
  });
});

test("unknown coverage shows the amounts without claiming an allowance", async () => {
  await render({ coverage: "unknown" });
  await shows("12.5 hr");
  expect(text()).not.toMatch(/included|% used/);
  expect(container.querySelector('[role="progressbar"]')).toBeNull();
});

test("no usage is stated, with the included amounts for a covered account", async () => {
  const empty = cloudMeterFixture({
    runningSeconds: 0,
    retainedDisks: 0,
    retainedStorageGiB: 0,
    includesConservativeIntervals: false,
  });
  await render({ reader: async () => empty });
  await shows("No cloud usage in the last 31 days.");
  await shows("0 of 100 hr included");
});

test("a plan without Cloud and no usage lists no allowance", async () => {
  const empty = cloudMeterFixture({ runningSeconds: 0, retainedDisks: 0, retainedStorageGiB: 0 });
  await render({ coverage: "not-included", reader: async () => empty });
  await shows("Amble Cloud is not included in your current plan.");
  expect(text()).not.toMatch(/100|GiB/);
});

test("loading, signed out and unavailable account states read nothing", async () => {
  const reader = vi.fn(() => new Promise<never>(() => undefined));
  await render({ reader });
  await shows("Loading cloud usage…");
  expect(reader).toHaveBeenCalledTimes(1);
  for (const [state, copy] of [
    ["signed-out", "Sign in to your Amble account to see cloud usage."],
    ["unavailable", "Cloud usage is unavailable right now."],
    ["loading", "Loading cloud usage…"],
  ] as const) {
    await act(async () => root.unmount());
    container.remove();
    const unread = vi.fn();
    await render({ account: state, accountIdentity: null, reader: unread });
    await shows(copy);
    expect(unread).not.toHaveBeenCalled();
  }
});

test.each([
  ["CLOUD_UNAVAILABLE", "Cloud usage is unavailable right now."],
  ["CLOUD_AUTH_REQUIRED", "Sign in again to view cloud usage."],
  ["WEB_ACCESS_UNAVAILABLE", "turn on Web Access"],
])("a refused read (%s) shows no figures", async (code, copy) => {
  await render({ reader: failing(code) });
  await shows(copy);
  expect(text()).not.toMatch(/GiB|\d hr/);
});

test("a failed refresh keeps the last-known figures and says so", async () => {
  const reader = vi
    .fn()
    .mockResolvedValueOnce(cloudMeterFixture())
    .mockImplementation(failing("CLOUD_UNAVAILABLE"));
  await render({ reader });
  await shows("12.5 of 100 hr included");
  await act(async () =>
    container.querySelector<HTMLElement>('[data-testid="cloud-usage-refresh"]')!.click(),
  );
  await shows("Showing last-known usage.");
  await shows("12.5 of 100 hr included");
});
