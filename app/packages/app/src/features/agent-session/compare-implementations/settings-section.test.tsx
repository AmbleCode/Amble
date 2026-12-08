/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ComparisonExperimentsSection } from "./settings-section";
import { comparisonEnglish } from "./text";

const fixture = vi.hoisted(() => ({
  enabled: false,
  update: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("./availability", () => ({ COMPARE_IMPLEMENTATIONS_ENTRY_ENABLED: true }));
vi.mock("@/hooks/use-settings", () => ({
  useAppSettings: () => ({
    settings: { compareImplementationsEnabled: fixture.enabled },
    updateSettings: fixture.update,
  }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) =>
      comparisonEnglish[key.split(".").at(-1) as "title" | "hint" | "experimental"],
  }),
}));
vi.mock("@/components/settings", () => ({
  SettingsCard: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SettingsSwitch: ({
    label,
    value,
    onValueChange,
  }: {
    label: string;
    value: boolean;
    onValueChange(value: boolean): void;
  }) => {
    const handleClick = React.useCallback(() => onValueChange(!value), [onValueChange, value]);
    return (
      <button
        type="button"
        role="switch"
        aria-label={label}
        aria-checked={value}
        onClick={handleClick}
      />
    );
  },
}));
vi.mock("@/components/settings/headings/settings-section", () => ({
  SettingsSection: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
}));
vi.mock("@/components/ui/status-badge", () => ({ StatusBadge: () => null }));
afterEach(() => {
  cleanup();
  fixture.enabled = false;
  fixture.update.mockClear();
});
it("presents the device-local switch off and saves only its own preference", () => {
  const view = render(<ComparisonExperimentsSection />);
  const toggle = view.getByRole("switch", { name: "Compare implementations" });
  expect(toggle.getAttribute("aria-checked")).toBe("false");
  fireEvent.click(toggle);
  expect(fixture.update).toHaveBeenCalledExactlyOnceWith({ compareImplementationsEnabled: true });
});
it("turns off without changing saved comparisons or another experiment", () => {
  fixture.enabled = true;
  const view = render(<ComparisonExperimentsSection />);
  fireEvent.click(view.getByRole("switch", { name: "Compare implementations" }));
  expect(fixture.update).toHaveBeenCalledExactlyOnceWith({ compareImplementationsEnabled: false });
});
