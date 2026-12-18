import React from "react";
import { Text, View } from "react-native";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import type { Theme } from "@/styles/theme";
import { AccountHandoffSetting } from "./account-section";
import { visibleAccountHandoffMessages } from "./presentation";
import type { StreamItem } from "@/types/stream";

const fixture = vi.hoisted(() => ({
  mode: "dark" as "light" | "dark",
  showAccountHandoffMessages: false,
  updateSettings: vi.fn(),
}));
vi.mock("react-native-unistyles", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-native-unistyles")>();
  const themes = await import("@/styles/theme");
  const theme = () => (fixture.mode === "dark" ? themes.darkTheme : themes.lightTheme);
  return {
    ...original,
    useUnistyles: () => ({ theme: theme(), rt: { breakpoint: undefined } }),
    StyleSheet: {
      ...original.StyleSheet,
      create: (styles: Record<string, unknown> | ((palette: Theme) => Record<string, unknown>)) => {
        if (typeof styles !== "function") return styles;
        return new Proxy(
          {},
          {
            get: (_target, key) => Reflect.get(styles(theme()), key),
            ownKeys: () => Reflect.ownKeys(styles(theme())),
            getOwnPropertyDescriptor: (_target, key) => {
              const descriptor = Object.getOwnPropertyDescriptor(styles(theme()), key);
              return descriptor ? { ...descriptor, configurable: true } : undefined;
            },
          },
        );
      },
    },
    withUnistyles: (Component: React.ElementType, mapping?: (palette: Theme) => object) =>
      function Themed({
        uniProps,
        ...props
      }: { uniProps?: (palette: Theme) => object } & Record<string, unknown>) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
  };
});
vi.mock("@/hooks/use-settings", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useAppSettings: () => ({ settings: fixture, updateSettings: fixture.updateSettings }),
}));
vi.mock("expo-router", () => ({ router: { push: vi.fn(), replace: vi.fn() } }));
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({ t: (key: string) => key }),
}));

beforeEach(() => {
  fixture.showAccountHandoffMessages = false;
  fixture.updateSettings.mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);

const notices: StreamItem[] = [
  {
    kind: "notification",
    sourceType: "notification",
    id: "fork",
    timestamp: new Date(0),
    level: "info",
    message:
      "AGENT_ACCOUNT_FORK: Now using Work account. Continuing in this chat with Fork context.",
  },
  {
    kind: "notification",
    sourceType: "notification",
    id: "failure",
    timestamp: new Date(0),
    level: "warning",
    message: "Could not switch accounts. Check the connection, then retry.",
  },
];
const FIXTURE_STYLES = {
  dark: { root: { padding: 16, backgroundColor: "#171717" }, text: { color: "#ffffff" } },
  light: { root: { padding: 16, backgroundColor: "#ffffff" }, text: { color: "#171717" } },
};
function Fixture() {
  return (
    <View style={FIXTURE_STYLES[fixture.mode].root}>
      <AccountHandoffSetting />
      {visibleAccountHandoffMessages(notices, fixture.showAccountHandoffMessages).map((item) =>
        item.kind === "notification" ? (
          <Text key={item.id} style={FIXTURE_STYLES[fixture.mode].text}>
            {item.message}
          </Text>
        ) : null,
      )}
    </View>
  );
}

it.each([
  { width: 1100, height: 800, theme: "dark" as const },
  { width: 390, height: 844, theme: "light" as const },
])("account handoff visibility at $width with $theme theme", async ({ width, height, theme }) => {
  await page.viewport(width, height);
  fixture.mode = theme;
  const view = render(<Fixture />);
  const toggle = view.getByRole("switch", { name: "Show account handoff messages" });
  expect(toggle.getAttribute("aria-checked")).toBe("false");
  expect(view.queryByText(notices[0].kind === "notification" ? notices[0].message : "")).toBeNull();
  expect(
    view.getByText("Could not switch accounts. Check the connection, then retry."),
  ).toBeTruthy();
  fireEvent.click(toggle);
  expect(fixture.updateSettings).toHaveBeenCalledWith({ showAccountHandoffMessages: true });
  fixture.showAccountHandoffMessages = true;
  view.rerender(<Fixture />);
  expect(
    view
      .getByRole("switch", { name: "Show account handoff messages" })
      .getAttribute("aria-checked"),
  ).toBe("true");
  expect(view.getByText(notices[0].kind === "notification" ? notices[0].message : "")).toBeTruthy();
  // The actual switch animates for 180ms; capture its settled state.
  await new Promise((resolve) => setTimeout(resolve, 250));
  await page.screenshot({
    path: `../../../../output/account-switch-fork-20261023/account-handoff-${width}-${theme}.png`,
  });
  fireEvent.click(view.getByRole("switch", { name: "Show account handoff messages" }));
  expect(fixture.updateSettings).toHaveBeenLastCalledWith({ showAccountHandoffMessages: false });
  fixture.showAccountHandoffMessages = false;
  view.rerender(<Fixture />);
  expect(view.queryByText(notices[0].kind === "notification" ? notices[0].message : "")).toBeNull();
});
