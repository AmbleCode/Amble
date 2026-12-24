import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { ProviderQuickStartContent } from "./surface";

const fixture = vi.hoisted(() => ({ theme: "dark" }));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: vi.fn(async () => {}) }));
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet } = await import("react-native");
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  return {
    StyleSheet: {
      ...StyleSheet,
      create: (
        factory: object | ((theme: import("@/styles/theme").Theme) => Record<string, unknown>),
      ) =>
        typeof factory === "function"
          ? new Proxy(
              {},
              {
                get: (_, name) =>
                  factory(fixture.theme === "dark" ? darkTheme : lightTheme)[String(name)],
              },
            )
          : factory,
    },
    withUnistyles:
      (Component: React.ElementType) =>
      ({ uniProps, ...props }: { uniProps?: (theme: import("@/styles/theme").Theme) => object }) =>
        React.createElement(Component, {
          ...props,
          ...uniProps?.(fixture.theme === "dark" ? darkTheme : lightTheme),
        }),
    useUnistyles: () => ({
      theme: fixture.theme === "dark" ? darkTheme : lightTheme,
      rt: {},
    }),
  };
});
let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  vi.unstubAllGlobals();
});

test.each([212, 320, 960])(
  "free AI setup and recovery fit real controls at %ipx in both themes",
  async (width) => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 780);
    const container = document.createElement("div");
    container.style.width = `${width}px`;
    document.body.append(container);
    const root = createRegistriesRoot(container);
    dispose = () => {
      act(() => root.unmount());
      container.remove();
    };
    const setUp = vi.fn(),
      connect = vi.fn();
    for (const theme of ["dark", "light"]) {
      fixture.theme = theme;
      const { darkTheme, lightTheme } = await import("@/styles/theme");
      container.style.background = (theme === "dark" ? darkTheme : lightTheme).colors.surface0;
      act(() =>
        root.render(
          <ProviderQuickStartContent
            key={theme}
            unavailable={false}
            canSetUp
            busy={false}
            error=""
            onSetUp={setUp}
            onConnect={connect}
          />,
        ),
      );
      await expect
        .element(page.getByText("No AI providers are connected", { exact: true }))
        .toBeVisible();
      await expect
        .element(page.getByTestId("opencode-data-notice"))
        .toHaveTextContent("Some free models may use submitted data to improve their models.");
      const aboutBounds = page.getByTestId("opencode-about").element().getBoundingClientRect();
      const policy = page.getByRole("link", { name: "Data Policies", exact: true });
      const policyBounds = policy.element().getBoundingClientRect();
      expect(aboutBounds.right).toBeLessThanOrEqual(policyBounds.left);
      expect(
        Math.abs(
          (aboutBounds.top + aboutBounds.bottom) / 2 - (policyBounds.top + policyBounds.bottom) / 2,
        ),
      ).toBeLessThanOrEqual(1);
      const beforePolicy = setUp.mock.calls.length;
      await policy.click();
      const { openExternalUrl } = await import("@/utils/open-external-url");
      expect(openExternalUrl).toHaveBeenLastCalledWith(
        "https://opencode.ai/v2/docs/console/models/#privacy",
      );
      expect(setUp).toHaveBeenCalledTimes(beforePolicy);
      if (width >= 720) {
        const beforeSetup = setUp.mock.calls.length;
        await page.getByRole("button", { name: "About OpenCode", exact: true }).click();
        await expect
          .element(
            page.getByText(
              "Amble is not affiliated with, sponsored by, or endorsed by OpenCode or Anomaly.",
            ),
          )
          .toBeVisible();
        await page.getByRole("link", { name: "Terms", exact: true }).click();
        expect(openExternalUrl).toHaveBeenLastCalledWith(
          "https://opencode.ai/legal/terms-of-service",
        );
        expect(setUp).toHaveBeenCalledTimes(beforeSetup);
        await page.getByRole("button", { name: /close/i }).click();
        await expect.poll(() => page.getByTestId("opencode-information").query()).toBeNull();
      }
      await page.getByRole("button", { name: "Set up free AI", exact: true }).click();
      await page.getByRole("button", { name: "Connect a provider", exact: true }).click();
      const bounds = container.getBoundingClientRect();
      for (const button of container.querySelectorAll<HTMLElement>('[role="button"]')) {
        expect(button.getBoundingClientRect().right).toBeLessThanOrEqual(bounds.right + 1);
        expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth + 1);
      }
      expect(container.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: `../../../../../../../output/opencode-notice-inline-20261022/${theme}-${width}.png`,
        fullPage: true,
      });
      act(() =>
        root.render(
          <ProviderQuickStartContent
            unavailable
            canSetUp
            busy={false}
            error="Try again. (PROVIDER_SETUP_FAILED)"
            onSetUp={setUp}
            onConnect={connect}
          />,
        ),
      );
      await expect
        .element(page.getByText("No AI providers are ready", { exact: true }))
        .toBeVisible();
      await expect.element(page.getByRole("alert")).toBeVisible();
      act(() =>
        root.render(
          <ProviderQuickStartContent
            unavailable={false}
            noFreeModel
            canSetUp
            busy={false}
            error=""
            onSetUp={setUp}
            onConnect={connect}
          />,
        ),
      );
      await expect
        .element(page.getByText("No free OpenCode model is available", { exact: true }))
        .toBeVisible();
      await expect
        .element(page.getByRole("button", { name: "Check OpenCode", exact: true }))
        .toBeVisible();
    }
    expect(setUp).toHaveBeenCalledTimes(2);
    expect(connect).toHaveBeenCalledTimes(2);
  },
);
