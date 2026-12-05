/**
 * @vitest-environment jsdom
 */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const plugins = vi.hoisted(() => ({
  list: [] as Array<{
    id: string;
    serverId: string;
    locale: string;
    i18n: { resolve: (text: string) => string };
    settingsScreens: Array<{ id: string; title: string }>;
  }>,
}));

vi.mock("react-native-unistyles", () => ({
  StyleSheet: { create: (value: unknown) => value },
  withUnistyles: (component: unknown) => component,
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));
vi.mock("lucide-react-native", () => ({ ArrowLeft: () => null, Settings: () => null }));
vi.mock("@/components/settings", () => ({
  SettingsCard: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SettingsAction: ({ label }: { label: string }) => <div data-testid="action">{label}</div>,
}));
vi.mock("@/components/ui/button", () => ({ Button: () => null }));
vi.mock("@/components/ui/pane-content-toolbar", () => ({
  ToolbarButton: () => null,
  paneContentToolbarIconSize: () => 16,
}));
vi.mock("@/components/ui/segmented-control", () => ({ SegmentedControl: () => null }));
vi.mock("@/constants/layout", () => ({ useIsCompactFormFactor: () => false }));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => true }));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => null,
  useHostRuntimeIsConnected: () => true,
  useHosts: () => [],
}));
vi.mock("../icons", () => ({ PluginIconView: () => null }));
vi.mock("../registry", () => ({
  useInstalledPlugin: () => null,
  useInstalledPlugins: () => plugins.list,
}));
vi.mock("../installation-provider", () => ({ PluginInstallationProvider: () => null }));
vi.mock("../surface-error-boundary", () => ({ SurfaceErrorBoundary: () => null }));
vi.mock("../theme", () => ({ toPluginTheme: () => ({}) }));

import { BundledPluginSettingsActions } from "./index";

function plugin(id: string, screenTitle: string, serverId = "host-a") {
  return {
    id,
    serverId,
    locale: "en",
    i18n: { resolve: (text: string) => text },
    settingsScreens: [{ id: "appearance", title: screenTitle }],
  };
}

afterEach(cleanup);

describe("BundledPluginSettingsActions", () => {
  it("lists settings of plugins that have no installed row by default", () => {
    plugins.list = [
      plugin("terminal-appearance", "Terminal Appearance"),
      plugin("listed", "Other"),
    ];
    const view = render(
      <BundledPluginSettingsActions serverId="host-a" installedIds={["listed"]} />,
    );
    expect(view.getAllByTestId("action").map((node) => node.textContent)).toEqual([
      "Terminal Appearance",
    ]);
  });

  it("lists the settings of the named add-ons even though they have installed rows", () => {
    plugins.list = [
      plugin("terminal-appearance", "Terminal Appearance"),
      plugin("other-addon", "Other"),
      plugin("elsewhere", "Elsewhere", "host-b"),
    ];
    const view = render(
      <BundledPluginSettingsActions
        serverId="host-a"
        installedIds={["terminal-appearance", "other-addon"]}
        onlyIds={["terminal-appearance"]}
      />,
    );
    expect(view.getAllByTestId("action").map((node) => node.textContent)).toEqual([
      "Terminal Appearance",
    ]);
  });
});
