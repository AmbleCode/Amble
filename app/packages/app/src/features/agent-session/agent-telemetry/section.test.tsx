/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AgentTelemetrySetting } from "./section";

const state = vi.hoisted(() => ({
  agentTelemetryEnabled: false,
  updateSettings: vi.fn(),
}));

vi.mock("@/components/ui/switch", () => ({
  Switch: ({
    value,
    onValueChange,
    disabled,
    accessibilityLabel,
  }: {
    value: boolean;
    onValueChange?: (value: boolean) => void;
    disabled?: boolean;
    accessibilityLabel?: string;
  }) => {
    const handleClick = () => onValueChange?.(!value);
    return (
      <button
        type="button"
        role="switch"
        aria-label={accessibilityLabel}
        aria-checked={value}
        disabled={disabled}
        onClick={handleClick}
      />
    );
  },
}));

vi.mock("@/hooks/use-settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-settings")>()),
  useAppSettings: () => ({
    settings: { agentTelemetryEnabled: state.agentTelemetryEnabled },
    updateSettings: state.updateSettings,
  }),
}));

beforeEach(() => {
  state.agentTelemetryEnabled = false;
  state.updateSettings.mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);

test("agent telemetry starts disabled and can be enabled from Appearance", () => {
  const view = render(<AgentTelemetrySetting />);
  const toggle = view.getByRole("switch", { name: "Token speed" });

  expect(toggle.getAttribute("aria-checked")).toBe("false");
  expect(view.queryByText("Experimental")).toBeNull();

  fireEvent.click(toggle);
  expect(state.updateSettings).toHaveBeenCalledWith({ agentTelemetryEnabled: true });
});

test("the switch preserves a saved enable and can disable it", () => {
  state.agentTelemetryEnabled = true;
  const view = render(<AgentTelemetrySetting />);
  const toggle = view.getByRole("switch", { name: "Token speed" });

  expect(toggle.getAttribute("aria-checked")).toBe("true");
  fireEvent.click(toggle);
  expect(state.updateSettings).toHaveBeenCalledWith({ agentTelemetryEnabled: false });
});
