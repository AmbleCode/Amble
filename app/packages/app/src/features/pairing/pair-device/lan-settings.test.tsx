/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { PreviewLanSettingsPanel } from "./lan-settings";

const fixture = vi.hoisted(() => ({
  bridge: { lanState: vi.fn(), saveLan: vi.fn() },
  restart: vi.fn(),
}));
vi.mock("@/desktop/host", () => ({ getDesktopHost: () => ({ clientPreview: fixture.bridge }) }));
vi.mock("@/desktop/daemon/desktop-daemon", () => ({ restartDesktopDaemon: fixture.restart }));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    disabled,
    onPress,
    accessibilityLabel,
    accessibilityRole,
    accessibilityState,
  }: React.PropsWithChildren<{
    disabled?: boolean;
    onPress?(): void;
    accessibilityLabel?: string;
    accessibilityRole?: string;
    accessibilityState?: { checked?: boolean; selected?: boolean };
  }>) => (
    <button
      type="button"
      role={accessibilityRole}
      disabled={disabled}
      onClick={onPress}
      aria-label={accessibilityLabel}
      aria-checked={accessibilityState?.checked}
      aria-selected={accessibilityState?.selected}
    >
      {children}
    </button>
  ),
}));
const initial = {
  saved: { enabled: false },
  effective: null,
  active: false,
  locked: false,
  restartRequired: false,
  choices: [{ interfaceName: "Ethernet", address: "192.168.1.3" }],
};
beforeEach(() => {
  vi.stubGlobal("React", React);
  fixture.bridge.lanState.mockReset().mockResolvedValue(initial);
  fixture.bridge.saveLan.mockReset().mockResolvedValue({ ...initial, restartRequired: true });
  fixture.restart.mockReset();
});
afterEach(cleanup);
test("requires explicit network selection and saves before offering a separately invoked restart", async () => {
  const view = render(<PreviewLanSettingsPanel />);
  const toggle = await view.findByRole("switch", { name: "Enable nearby app viewing" });
  await waitFor(() => expect((toggle as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(toggle);
  fireEvent.click(view.getByRole("button", { name: "Save LAN settings" }));
  expect(fixture.bridge.saveLan).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("radio", { name: /Ethernet/ }));
  fireEvent.click(view.getByRole("button", { name: "Save LAN settings" }));
  await waitFor(() =>
    expect(fixture.bridge.saveLan).toHaveBeenCalledWith({
      enabled: true,
      interfaceName: "Ethernet",
      address: "192.168.1.3",
      port: 6791,
    }),
  );
  await view.findByRole("button", { name: "Restart host" });
  expect(fixture.restart).not.toHaveBeenCalled();
});
test("operator override locks changes and reports inactive state in text", async () => {
  fixture.bridge.lanState.mockResolvedValue({
    ...initial,
    locked: true,
    code: "PREVIEW_ACCESS_UNAVAILABLE",
  });
  const view = render(<PreviewLanSettingsPanel />);
  await view.findByText(/Controlled by host launch settings/);
  expect(
    (view.getByRole("button", { name: "Save LAN settings" }) as HTMLButtonElement).disabled,
  ).toBe(true);
  expect(view.getByText(/LAN preview inactive/)).toBeTruthy();
});
test("refresh replaces the displayed port and saves that same value", async () => {
  const selection = {
    enabled: true,
    interfaceName: "Ethernet",
    address: "192.168.1.3",
    port: 6791,
  };
  fixture.bridge.lanState.mockResolvedValue({ ...initial, saved: selection });
  const view = render(<PreviewLanSettingsPanel />);
  const input = (await view.findByLabelText("LAN preview port")) as HTMLInputElement;
  expect(input.value).toBe("6791");
  fixture.bridge.lanState.mockResolvedValue({
    ...initial,
    saved: { ...selection, port: 7800 },
  });
  fireEvent.click(view.getByRole("button", { name: "Refresh LAN settings" }));
  await waitFor(() => expect(input.value).toBe("7800"));
  fireEvent.click(view.getByRole("button", { name: "Save LAN settings" }));
  await waitFor(() =>
    expect(fixture.bridge.saveLan).toHaveBeenCalledWith({ ...selection, port: 7800 }),
  );
});
test("late initial load cannot overwrite an explicitly refreshed configuration", async () => {
  let completeInitial!: (state: unknown) => void;
  fixture.bridge.lanState.mockImplementationOnce(
    () => new Promise((resolve) => (completeInitial = resolve)),
  );
  const view = render(<PreviewLanSettingsPanel />);
  fixture.bridge.lanState.mockResolvedValue({
    ...initial,
    saved: { enabled: true, interfaceName: "Ethernet", address: "192.168.1.3", port: 7800 },
  });
  fireEvent.click(view.getByRole("button", { name: "Refresh LAN settings" }));
  const input = (await view.findByLabelText("LAN preview port")) as HTMLInputElement;
  expect(input.value).toBe("7800");
  await act(async () => completeInitial(initial));
  expect(fixture.bridge.lanState).toHaveBeenCalledTimes(2);
  expect(view.getByLabelText("LAN preview port")).toBe(input);
  expect(input.value).toBe("7800");
});
