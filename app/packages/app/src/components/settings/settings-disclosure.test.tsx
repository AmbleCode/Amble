/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { PanelVisibilityProvider, usePanelVisible } from "./panel-visibility";
import { SettingsDisclosureRow } from "./settings-disclosure";

Object.assign(globalThis, { React });

vi.mock("react-native", () => ({
  Platform: { OS: "web" },
  View: ({ children, testID }: { children?: React.ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
  Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
  Pressable: ({
    children,
    onPress,
    testID,
    "aria-expanded": expanded,
  }: {
    children?: React.ReactNode | ((state: unknown) => React.ReactNode);
    onPress?: () => void;
    testID?: string;
    "aria-expanded"?: boolean;
  }) => (
    <button type="button" data-testid={testID} aria-expanded={expanded} onClick={onPress}>
      {typeof children === "function" ? children({ pressed: false, hovered: false }) : children}
    </button>
  ),
}));
vi.mock("react-native-unistyles", () => ({
  StyleSheet: { create: (factory: unknown) => factory },
  withUnistyles: (component: unknown) => component,
}));
vi.mock("lucide-react-native", () => ({
  ChevronDown: () => <span data-icon="chevron" />,
}));
vi.mock("@/styles/settings", () => ({ settingsStyles: {} }));

function Probe() {
  return <div data-testid="probe" data-visible={String(usePanelVisible())} />;
}

afterEach(cleanup);

describe("SettingsDisclosureRow", () => {
  test("mounts its owner only once the disclosure is opened", () => {
    const view = render(
      <SettingsDisclosureRow title="Tools" testID="disclosure">
        <Probe />
      </SettingsDisclosureRow>,
    );
    expect(view.queryByTestId("probe")).toBeNull();
    expect(view.getByTestId("disclosure-toggle").getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(view.getByTestId("disclosure-toggle"));
    expect(view.getByTestId("probe")).not.toBeNull();
    expect(view.getByTestId("disclosure-toggle").getAttribute("aria-expanded")).toBe("true");
  });

  test("reports a hidden parent as not visible even when the row is open", () => {
    const view = render(
      <PanelVisibilityProvider visible={false}>
        <SettingsDisclosureRow title="Tools" defaultOpen testID="disclosure">
          <Probe />
        </SettingsDisclosureRow>
      </PanelVisibilityProvider>,
    );
    // Open disclosure, hidden tab: owners must not be told they are visible.
    expect(view.getByTestId("probe").getAttribute("data-visible")).toBe("false");

    view.rerender(
      <PanelVisibilityProvider visible>
        <SettingsDisclosureRow title="Tools" defaultOpen testID="disclosure">
          <Probe />
        </SettingsDisclosureRow>
      </PanelVisibilityProvider>,
    );
    expect(view.getByTestId("probe").getAttribute("data-visible")).toBe("true");
  });

  test("keeps a visited owner mounted (drafts retained) across collapse", () => {
    const view = render(
      <PanelVisibilityProvider visible>
        <SettingsDisclosureRow title="Tools" testID="disclosure">
          <input data-testid="draft" defaultValue="unsaved" />
        </SettingsDisclosureRow>
      </PanelVisibilityProvider>,
    );
    fireEvent.click(view.getByTestId("disclosure-toggle"));
    const draft = view.getByTestId("draft");
    fireEvent.click(view.getByTestId("disclosure-toggle")); // collapse
    expect(view.getByTestId("draft")).toBe(draft); // same node, not unmounted
    fireEvent.click(view.getByTestId("disclosure-toggle")); // reopen
    expect(view.getByTestId("draft")).toBe(draft);
  });

  test("opens when a deep link targets the owner", () => {
    const view = render(
      <SettingsDisclosureRow title="Metadata" initiallyOpen testID="disclosure">
        <Probe />
      </SettingsDisclosureRow>,
    );
    expect(view.getByTestId("probe")).not.toBeNull();
  });

  test("supports controlled expansion and reports toggle intent", () => {
    const onOpenChange = vi.fn();
    const view = render(
      <SettingsDisclosureRow
        title="Tools"
        open={false}
        onOpenChange={onOpenChange}
        testID="disclosure"
      >
        <Probe />
      </SettingsDisclosureRow>,
    );
    expect(view.queryByTestId("probe")).toBeNull();
    fireEvent.click(view.getByTestId("disclosure-toggle"));
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(view.getByTestId("disclosure-toggle").getAttribute("aria-expanded")).toBe("false");
    view.rerender(
      <SettingsDisclosureRow title="Tools" open onOpenChange={onOpenChange} testID="disclosure">
        <Probe />
      </SettingsDisclosureRow>,
    );
    expect(view.getByTestId("probe")).not.toBeNull();
    expect(view.getByTestId("disclosure-toggle").getAttribute("aria-expanded")).toBe("true");
  });
});
