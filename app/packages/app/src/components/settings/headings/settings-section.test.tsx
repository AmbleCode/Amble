/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { SettingsSection } from "./settings-section";

Object.assign(globalThis, { React });

vi.mock("react-native", () => ({
  View: ({ children, testID }: { children?: React.ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
  Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
  Platform: {
    OS: "web",
    select: (options: Record<string, unknown>) => options.web ?? options.default,
  },
}));
vi.mock("react-native-unistyles", () => ({
  StyleSheet: { create: (factory: unknown) => factory },
  withUnistyles: (Component: unknown) => Component,
}));
vi.mock("@/appearance/text", () => ({
  AppearanceText: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
}));
vi.mock("@/components/ui/external-link", () => ({ ExternalLink: () => null }));
vi.mock("@/styles/settings", () => ({ settingsStyles: {} }));
vi.mock("./settings-info-tip", () => ({
  SettingsInfoTip: ({ testID }: { testID?: string }) => (
    <button type="button" data-testid={testID} />
  ),
}));

afterEach(cleanup);

test("renders its own heading by default", () => {
  const view = render(<SettingsSection title="General">content</SettingsSection>);
  expect(view.getByText("General")).toBeTruthy();
});

test("omits the heading when the page chrome already names the destination", () => {
  const view = render(
    <SettingsSection title="General" heading={false}>
      content
    </SettingsSection>,
  );
  expect(view.queryByText("General")).toBeNull();
  expect(view.getByText("content")).toBeTruthy();
});

test("keeps the info tip and trailing control when the heading is off", () => {
  const view = render(
    <SettingsSection
      title="Notifications"
      heading={false}
      info="Explains the section"
      trailing="Refresh"
      testID="notification-settings"
    >
      content
    </SettingsSection>,
  );
  expect(view.queryByText("Notifications")).toBeNull();
  expect(view.getByTestId("notification-settings-info")).toBeTruthy();
  expect(view.getByText("Refresh")).toBeTruthy();
});
