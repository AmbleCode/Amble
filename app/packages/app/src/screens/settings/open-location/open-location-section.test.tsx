/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { OpenLocationSection } from "./open-location-section";

const fixture = vi.hoisted(() => ({
  updateSettings: vi.fn(),
  settings: {} as Record<string, unknown>,
}));
vi.mock("@/hooks/use-settings", () => ({
  useAppSettings: () => ({ settings: fixture.settings, updateSettings: fixture.updateSettings }),
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/settings", () => ({
  SettingsSection: ({ testID, children }: React.PropsWithChildren<{ testID?: string }>) => (
    <section data-testid={testID}>{children}</section>
  ),
  SettingsCard: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  SettingsSelect: ({ testID, label, value }: { testID?: string; label: string; value: string }) => (
    <div data-testid={testID} data-value={value}>
      {label}
    </div>
  ),
}));

afterEach(cleanup);

it("shows the six Open location rows and leaves service URLs to Browser", () => {
  fixture.settings = {
    openInSidePane: { explorerFiles: true, diffs: false, chatFiles: true },
    pullRequestOpenLocation: "explorer",
  };
  const view = render(<OpenLocationSection />);
  expect(view.queryByTestId("settings-general-layout")).not.toBeNull();
  for (const id of [
    "explorerFiles",
    "diffs",
    "chatFiles",
    "diffFiles",
    "subagents",
    "pullRequests",
  ])
    expect(view.queryByTestId(`settings-layout-${id}`), `row ${id}`).not.toBeNull();
  expect(view.getByTestId("settings-layout-explorerFiles").dataset.value).toBe("side");
  expect(view.getByTestId("settings-layout-diffs").dataset.value).toBe("main");
  expect(view.getByTestId("settings-layout-pullRequests").dataset.value).toBe("explorer");
  expect(view.queryByTestId("settings-layout-serviceUrls")).toBeNull();
});
