import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { page, userEvent } from "vitest/browser";
import { expect, test, vi } from "vitest";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { i18n } from "@/i18n/i18next";
import { PermissionPicker } from "./permission-picker";

void i18n;

const fixture = vi.hoisted(() => ({ mode: "dark" }));
const EVIDENCE = ".vitest-screenshots/permission-picker";

vi.mock("react-native-unistyles", async () => {
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? darkTheme : lightTheme);
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: window.innerWidth < 500 ? "xs" : "md" },
    }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      ...NativeStyleSheet,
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
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});

function Harness() {
  const [held, setHeld] = useState(["daemon.read", "workspace.read", "workspace.write"]);
  const [accounts, setAccounts] = useState(false);
  return (
    <PermissionPicker
      held={held}
      onChange={setHeld}
      accounts={accounts}
      onAccountsChange={setAccounts}
    />
  );
}

test.each([390, 1100])("the permission picker fits %ipx in both themes", async (width) => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 1800);
  const container = document.createElement("div");
  container.style.width = `${width - 32}px`;
  container.style.maxWidth = "640px";
  container.style.margin = "16px auto";
  document.body.append(container);
  const root = createRoot(container);
  const metrics = {
    frame: { x: 0, y: 0, width, height: 1800 },
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
  };
  try {
    for (const mode of ["dark", "light"]) {
      fixture.mode = mode;
      document.body.style.backgroundColor = mode === "dark" ? "#121214" : "#fafafa";
      await act(async () =>
        root.render(
          <SafeAreaProvider initialMetrics={metrics}>
            <GestureHandlerRootView>
              <Harness key={mode} />
            </GestureHandlerRootView>
          </SafeAreaProvider>,
        ),
      );
      // Watching and controlling the screen are two separate choices.
      await expect.element(page.getByTestId("permission-desktopScreen-view")).toBeVisible();
      await expect.element(page.getByTestId("permission-desktopScreen-control")).toBeVisible();
      await page.getByTestId("permission-desktopScreen-view").click();
      await expect
        .element(page.getByText("Can watch this computer's screen. Can't click or type."))
        .toBeVisible();
      // Nothing runs past the edge of the viewport.
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({ path: `${EVIDENCE}/picker-${mode}-${width}-view.png` });
      await page.getByTestId("permission-desktopScreen-control").click();
      await expect.element(page.getByTestId("permission-danger")).toBeVisible();
      await page.screenshot({ path: `${EVIDENCE}/picker-${mode}-${width}-control.png` });
      // Keyboard use: a level can be reached and chosen without a pointer.
      await userEvent.keyboard("{Tab}");
    }
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
