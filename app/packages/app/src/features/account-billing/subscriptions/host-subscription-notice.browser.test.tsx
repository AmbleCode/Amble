import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { Theme } from "@/styles/theme";
import { HostSubscriptionNoticeView } from "./host-subscription-notice";
const fixture = vi.hoisted(() => ({ mode: "dark", textScale: 1 }));
const signedOutAccount = { known: true, connected: false, currentTier: null };
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => [],
  useHostRuntimeIsConnected: () => false,
}));
vi.mock("@/stores/session-store", () => ({ useSessionStore: () => undefined }));
vi.mock("@/hooks/use-visible-host-scope", () => ({ useVisibleHostScope: () => ({ hosts: [] }) }));
vi.mock("./upgrade", () => ({
  useUpgrade: () => ({ known: true, connected: false, currentTier: null }),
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
  { width: 1100, mode: "light", textScale: 1 },
  { width: 390, mode: "dark", textScale: 1.4 },
])("host subscription notices remain readable at $width px", async ({ width, mode, textScale }) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  Object.assign(fixture, { mode, textScale });
  await page.viewport(width, width < 600 ? 1300 : 900);
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  document.body.style.margin = "0";
  document.body.style.background = (mode === "dark" ? darkTheme : lightTheme).colors.background;
  container = document.createElement("div");
  container.style.cssText =
    "padding:20px;max-width:1100px;box-sizing:border-box;margin:auto;display:flex;flex-direction:column;gap:20px";
  document.body.append(container);
  root = createRoot(container);
  const base = {
    hostName: "Robinson’s Windows computer for AmbleCode",
    connected: true,
    developerAccess: true,
    account: { known: true, connected: true, currentTier: "ai" as const },
  };
  await act(async () =>
    root.render(
      <>
        <HostSubscriptionNoticeView {...base} hostTier="free" />
        <HostSubscriptionNoticeView {...base} hostTier="premium" />
        <HostSubscriptionNoticeView {...base} hostTier="ai" account={signedOutAccount} />
      </>,
    ),
  );
  expect(container.textContent).toContain("uses Free");
  expect(container.textContent).toContain("uses Amble Premium");
  expect(container.textContent).toContain("provides Amble Pro access");
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  for (const notice of container.querySelectorAll('[data-testid="host-subscription-notice"]'))
    expect(notice.scrollWidth).toBeLessThanOrEqual(notice.clientWidth + 1);
  await page.screenshot({
    element: container,
    path: `../../../../../../../output/apple-payments-20261009/host-reminder-${width}.png`,
  });
  await act(async () =>
    root.render(<HostSubscriptionNoticeView {...base} hostTier="ai" connected={false} />),
  );
  expect(container.querySelector('[data-testid="host-subscription-notice"]')).toBeNull();
});
