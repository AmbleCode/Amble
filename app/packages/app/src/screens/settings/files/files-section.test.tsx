/** @vitest-environment jsdom */
import React from "react";
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { FilesSettingsSection } from "./files-section";

vi.mock("react-native-unistyles", async () => {
  const { darkTheme: theme } = await import("@/styles/theme");
  return {
    StyleSheet: {
      create: (factory: unknown) => (typeof factory === "function" ? factory(theme) : factory),
    },
    withUnistyles: (Component: unknown) => Component,
  };
});
vi.mock("@/styles/settings", () => ({ settingsStyles: { card: {}, row: {} } }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/settings", () => ({
  SettingsSection: ({ title, children }: { title?: string; children?: React.ReactNode }) =>
    React.createElement("section", null, React.createElement("h2", null, title), children),
  SettingsCard: ({ children }: { children?: React.ReactNode }) =>
    React.createElement("div", null, children),
  SettingsRow: ({ children }: { children?: React.ReactNode }) =>
    React.createElement("div", null, children),
}));
vi.mock("@/file-panels", () => ({
  useFilePanelSettings: () => ({ rows: [], choose: vi.fn(), askAgain: vi.fn() }),
  filePanelIcon: vi.fn(),
  filePanelOptionLabel: vi.fn(),
  filePanelSelectorLabel: vi.fn(),
}));
vi.mock("@/plugins/icons", () => ({ PluginIconView: () => null }));
vi.mock("@/components/ui/button", () => ({ Button: () => null }));
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: () => null,
  DropdownMenuContent: () => null,
  DropdownMenuItem: () => null,
}));
vi.mock("@/components/ui/dropdown-trigger", () => ({ DropdownTrigger: () => null }));

afterEach(cleanup);

test("renders the Files section empty state when no file type has competing panels", () => {
  const view = render(<FilesSettingsSection />);

  expect(view.getByText("settings.files.title")).toBeTruthy();
  expect(view.getByTestId("file-panel-settings-empty").textContent).toBe("settings.files.empty");
  expect(view.queryByText("settings.files.openSection")).toBeNull();
  expect(view.queryByText("settings.files.downloadsSection")).toBeNull();
});
