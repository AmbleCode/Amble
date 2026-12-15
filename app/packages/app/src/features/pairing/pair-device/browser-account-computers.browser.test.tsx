import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { page } from "vitest/browser";
import { expect, test, vi } from "vitest";
import type { Theme } from "@/styles/theme";

const appearance = vi.hoisted(() => ({ dark: true, scale: 1 }));
vi.mock("lucide-react-native", async () => {
  const original = await vi.importActual("lucide-react-native");
  const icons = await Promise.all(
    Object.entries({
      RotateCw: "rotate-cw",
      Monitor: "monitor",
      CheckSquare: "square-check-big",
      Square: "square",
    }).map(async ([name, path]) => [
      name,
      (await vi.importActual<{ default: React.ElementType }>(`lucide-react-native/icons/${path}`))
        .default,
    ]),
  );
  return { ...original, ...Object.fromEntries(icons) };
});
vi.mock("react-native-svg", async () => {
  // @ts-expect-error Web-only SVG elements have no declaration file.
  return import("react-native-svg/lib/module/elements.web.js");
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => {
    const theme = appearance.dark ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, value]) => [key, value * appearance.scale]),
      ),
    } as Theme;
  };
  return {
    StyleSheet: {
      create: (styles: object | ((theme: Theme) => Record<string, unknown>)) =>
        typeof styles === "function"
          ? new Proxy({}, { get: (_target, key) => styles(current())[String(key)] })
          : styles,
    },
    useUnistyles: () => ({ theme: current(), rt: {} }),
    withUnistyles:
      (Component: React.ElementType, map?: (theme: Theme) => object) =>
      ({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) =>
        React.createElement(Component, { ...props, ...map?.(current()), ...uniProps?.(current()) }),
  };
});

vi.mock("@/features/account-billing/account", async () => ({
  AccountComputerTile: (await import("../../account-billing/account/computer-picker"))
    .AccountComputerTile,
  AccountComputerPickerHeader: (await import("../../account-billing/account/computer-picker"))
    .AccountComputerPickerHeader,
  AccountSignInPanel: () => null,
  reconcileDiscoveredHosts: (await import("../../account-billing/account/discovery-model"))
    .reconcileDiscoveredHosts,
  getAccountBridge: () => ({
    directory: async () => ({
      phase: "available",
      userId: "123e4567-e89b-42d3-a456-426614174000",
      code: null,
      entries: [
        {
          offer: {
            serverId: "office-pc",
            daemonPublicKeyB64: "A".repeat(43) + "=",
            relayEndpoint: "relay.lyrestudio.net:443",
            relayUseTls: true,
            hostname: "A long office computer name that stays readable",
          },
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
        },
      ],
    }),
  }),
  getAccountAccessToken: async () => "token",
  getAccountSessionGeneration: () => 1,
  isAccountSessionCurrent: () => true,
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => [],
  getHostRuntimeStore: () => ({ getHosts: () => [] }),
  useHostMutations: () => ({ enrollAccountHost: async () => ({ serverId: "office-pc" }) }),
}));

import { BrowserAccountComputers } from "./browser-account-computers";

function continueWithoutSelection() {}

test.each([
  { width: 320, dark: true, scale: 1 },
  { width: 390, dark: false, scale: 1.4 },
  { width: 1024, dark: false, scale: 1 },
])(
  "browser computer choices fit $width with checkboxes and one action",
  async ({ width, dark, scale }) => {
    appearance.dark = dark;
    appearance.scale = scale;
    await page.viewport(width, 844);
    document.body.style.margin = "0";
    const container = document.createElement("div");
    container.style.padding = "24px";
    container.style.background = dark ? "#151a19" : "#f8faf9";
    const onSaved = vi.fn();
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      act(() =>
        root.render(
          <BrowserAccountComputers onContinue={continueWithoutSelection} onSaved={onSaved} />,
        ),
      );
      const button = await page.getByRole("checkbox", { name: /A long office computer/i });
      await expect.element(button).toBeVisible();
      const heading = page
        .getByRole("heading", { name: "Select Computers To Pair With" })
        .element()
        .getBoundingClientRect();
      const header = page
        .getByTestId("account-computer-picker-header")
        .element()
        .getBoundingClientRect();
      const refresh = page
        .getByRole("button", { name: "Refresh computers" })
        .element()
        .getBoundingClientRect();
      expect(
        Math.abs(heading.left + heading.width / 2 - (header.left + header.width / 2)),
      ).toBeLessThanOrEqual(1);
      expect(refresh.left).toBeGreaterThanOrEqual(heading.right);
      // Touch widths keep a 44pt target; the shared md control is 32 on a pointer desktop.
      expect(refresh.width).toBeGreaterThanOrEqual(width < 600 ? 44 : 32);
      expect(refresh.height).toBeGreaterThanOrEqual(width < 600 ? 44 : 32);
      expect(
        page.getByRole("button", { name: "Refresh computers" }).element().querySelector("svg path"),
      ).toBeTruthy();
      expect(container.textContent).not.toContain("Your computers");
      expect(container.textContent).not.toContain("Refresh computers");
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
      await expect
        .element(page.getByRole("button", { name: "Continue", exact: true }))
        .toBeVisible();
      await button.click();
      await expect.element(button).toHaveAttribute("aria-checked", "true");
      await expect.element(page.getByRole("button", { name: "Pair and continue" })).toBeVisible();
      expect(button.element().querySelector("svg path")).toBeTruthy();
      expect(onSaved).not.toHaveBeenCalled();
      await page.screenshot({
        path: `../../../../output/first-launch-account-20261017/all-pages-connect-picker-${width}.png`,
        element: document.body,
      });
      await page.getByRole("button", { name: "Pair and continue" }).click();
      await vi.waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  },
);
