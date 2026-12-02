/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BrowserSection } from "./browser-section";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/hooks/use-settings", () => ({ useAppSettings: () => ({}) }));
vi.mock("@/desktop/browser/settings/browser-data-section", () => ({
  BrowserDataSection: () => <div data-testid="browser-data" />,
}));
vi.mock("@/components/settings", () => ({
  SettingsSection: ({ children }: React.PropsWithChildren) => <section>{children}</section>,
  SettingsCard: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  SettingsRow: ({ testID, children }: React.PropsWithChildren<{ testID?: string }>) => (
    <div data-testid={testID}>{children}</div>
  ),
}));
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  DropdownMenuContent: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  DropdownMenuItem: ({
    children,
    onSelect,
    selected,
  }: React.PropsWithChildren<{ onSelect(): void; selected: boolean }>) => (
    <button type="button" data-selected={selected} onClick={onSelect}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/dropdown-trigger", () => ({
  DropdownTrigger: ({ children }: React.PropsWithChildren) => <span>{children}</span>,
}));

afterEach(cleanup);

it("owns the service URL preference beside browser data and reports the chosen behavior", () => {
  const change = vi.fn();
  const view = render(
    <BrowserSection serviceUrlBehavior="ask" onServiceUrlBehaviorChange={change} />,
  );
  expect(view.getByTestId("settings-browser-service-urls")).toBeTruthy();
  expect(view.getByTestId("browser-data")).toBeTruthy();
  expect(
    view.getByText("settings.general.serviceUrls.options.ask", { selector: "button" }).dataset
      .selected,
  ).toBe("true");
  fireEvent.click(view.getByText("settings.general.serviceUrls.options.external"));
  expect(change).toHaveBeenCalledExactlyOnceWith("external");
});
