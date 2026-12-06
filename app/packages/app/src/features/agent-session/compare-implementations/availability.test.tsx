/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ComparisonExperimentsSection } from "./settings-section";
import { COMPARE_IMPLEMENTATIONS_ENTRY_ENABLED } from "./availability";

vi.mock("@/hooks/use-settings", () => ({
  useAppSettings: () => ({
    settings: { compareImplementationsEnabled: true },
    updateSettings: vi.fn(),
  }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/components/settings", () => ({
  SettingsCard: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SettingsSwitch: () => <button type="button" role="switch" />,
}));
vi.mock("@/components/settings/headings/settings-section", () => ({
  SettingsSection: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
}));
vi.mock("@/components/ui/status-badge", () => ({ StatusBadge: () => null }));
afterEach(cleanup);

it("keeps the Experiments switch hidden while the owner switch is off", () => {
  expect(COMPARE_IMPLEMENTATIONS_ENTRY_ENABLED).toBe(false);
  const view = render(<ComparisonExperimentsSection />);
  expect(view.queryByRole("switch")).toBeNull();
  expect(view.container.textContent).toBe("");
});
