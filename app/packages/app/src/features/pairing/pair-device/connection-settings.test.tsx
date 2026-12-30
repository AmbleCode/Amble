/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { ConnectionSettingsPanel } from "./connection-settings";
import { PairDeviceServicesProvider, type PairDeviceServices } from "./services";
import { PanelVisibilityProvider } from "@/components/settings/panel-visibility";
import type { OwnerLanState } from "@getpaseo/protocol/owner-lan";

void i18n;

vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn() }));

const fixture = vi.hoisted(() => ({
  bridge: { lanState: vi.fn(), saveLan: vi.fn() },
  owner: { lanState: vi.fn(), saveLan: vi.fn(), saveOverlay: vi.fn() },
  restart: vi.fn(),
  foreground: true,
  switch: {
    toggle: (value: boolean, onValueChange?: (value: boolean) => void) => () =>
      onValueChange?.(!value),
  },
}));
vi.mock("@/desktop/host", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desktop/host")>()),
  getDesktopHost: () => ({ clientPreview: fixture.bridge, remoteOwner: fixture.owner }),
  isElectronRuntime: () => false,
}));
vi.mock("@/desktop/daemon/desktop-daemon", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desktop/daemon/desktop-daemon")>()),
  restartDesktopDaemon: fixture.restart,
}));
vi.mock("@/hooks/use-app-visible", () => ({ useAppVisible: () => fixture.foreground }));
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
    accessibilityState?: { checked?: boolean; selected?: boolean; expanded?: boolean };
  }>) => (
    <button
      type="button"
      role={accessibilityRole}
      disabled={disabled}
      onClick={onPress}
      aria-label={accessibilityLabel}
      aria-checked={accessibilityState?.checked}
      aria-selected={accessibilityState?.selected}
      aria-expanded={accessibilityState?.expanded}
    >
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/switch", () => ({
  Switch: ({
    value,
    onValueChange,
    disabled,
    accessibilityLabel,
  }: {
    value: boolean;
    onValueChange?(value: boolean): void;
    disabled?: boolean;
    accessibilityLabel?: string;
  }) => (
    <button
      type="button"
      role="switch"
      disabled={disabled}
      aria-label={accessibilityLabel}
      aria-checked={value}
      onClick={fixture.switch.toggle(value, onValueChange)}
    />
  ),
}));
const initial = {
  saved: { enabled: false as const },
  effective: null,
  active: false,
  locked: false,
  restartRequired: false,
  defaulted: false,
  choices: [{ interfaceName: "Ethernet", address: "192.168.1.3" }],
};
beforeEach(() => {
  fixture.foreground = true;
  vi.stubGlobal("React", React);
  fixture.bridge.lanState.mockReset().mockResolvedValue(initial);
  fixture.bridge.saveLan.mockReset().mockResolvedValue({ ...initial, restartRequired: true });
  fixture.owner.lanState.mockReset().mockResolvedValue(initial);
  fixture.owner.saveLan.mockReset().mockResolvedValue({ ...initial, restartRequired: true });
  fixture.owner.saveOverlay.mockReset().mockResolvedValue(initial);
  fixture.restart.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

// The switch is disabled until the host has answered, and a press before then does nothing.
async function turnOnNearbyAccess(view: ReturnType<typeof render>) {
  const toggle = view.getByRole("switch", { name: "Enable nearby full host access" });
  await waitFor(() => expect((toggle as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(toggle);
}

function networkServices(saveNetwork: PairDeviceServices["saveNetwork"]): PairDeviceServices {
  return {
    remote: true,
    owner: { lanState: vi.fn(async () => initial), saveLan: vi.fn(), saveOverlay: vi.fn() },
    preview: { lanState: vi.fn(async () => initial), saveLan: vi.fn() },
    saveNetwork,
    restart: vi.fn(),
  } as unknown as PairDeviceServices;
}

test("tab hiding pauses initial reads and preserves unsaved network drafts on return", async () => {
  const panel = (visible: boolean) => (
    <PanelVisibilityProvider visible={visible}>
      <ConnectionSettingsPanel />
    </PanelVisibilityProvider>
  );
  const view = render(panel(false));
  expect(fixture.owner.lanState).not.toHaveBeenCalled();
  expect(fixture.bridge.lanState).not.toHaveBeenCalled();
  view.rerender(panel(true));
  await waitFor(() => expect(fixture.owner.lanState).toHaveBeenCalledOnce());
  await turnOnNearbyAccess(view);
  view.rerender(panel(false));
  view.rerender(panel(true));
  expect(
    view
      .getByRole("switch", { name: "Enable nearby full host access" })
      .getAttribute("aria-checked"),
  ).toBe("true");
  expect(fixture.owner.lanState).toHaveBeenCalledTimes(2);
  expect(fixture.bridge.lanState).toHaveBeenCalledTimes(2);
  expect(fixture.owner.saveLan).not.toHaveBeenCalled();
});

test("remote network Save sends both validated drafts to the selected Owner adapter once", async () => {
  const saveNetwork = vi.fn(async () => ({ owner: initial, preview: initial }));
  const remote = networkServices(saveNetwork);
  const view = render(
    <PairDeviceServicesProvider services={remote as PairDeviceServices}>
      <ConnectionSettingsPanel />
    </PairDeviceServicesProvider>,
  );
  await waitFor(() => expect((remote as PairDeviceServices).owner.lanState).toHaveBeenCalledOnce());
  fireEvent.click(view.getByRole("button", { name: "Save LAN settings" }));
  await waitFor(() =>
    expect(saveNetwork).toHaveBeenCalledExactlyOnceWith({
      owner: { enabled: false },
      preview: { enabled: false },
    }),
  );
  expect(fixture.owner.saveLan).not.toHaveBeenCalled();
  expect(fixture.bridge.saveLan).not.toHaveBeenCalled();
});

test("a disconnected remote Save reports an unknown result and keeps the draft for refresh", async () => {
  const saveNetwork = vi.fn(async () => {
    throw new Error("OWNER_CONNECTION_CLOSED");
  });
  const remote = networkServices(saveNetwork);
  const view = render(
    <PairDeviceServicesProvider services={remote as PairDeviceServices}>
      <ConnectionSettingsPanel />
    </PairDeviceServicesProvider>,
  );
  await waitFor(() => expect((remote as PairDeviceServices).owner.lanState).toHaveBeenCalledOnce());
  fireEvent.click(view.getByRole("button", { name: "Save LAN settings" }));
  await waitFor(() =>
    expect(view.getByText(/Reconnect and refresh before trying again/)).toBeTruthy(),
  );
  expect(saveNetwork).toHaveBeenCalledOnce();
});

test("nearby host access is visible before the advanced disclosure", async () => {
  const view = render(<ConnectionSettingsPanel />);
  const owner = view.getByRole("switch", { name: "Enable nearby full host access" });
  expect(owner.getAttribute("aria-checked")).toBe("false");
  // Advanced app viewing stays hidden until asked for.
  expect(view.queryByRole("switch", { name: "Enable nearby app viewing" })).toBeNull();
  expect(view.getByRole("button", { name: "Save LAN settings" })).toBeTruthy();
});

test("renders the honest not-advertising reason with the interface choices", async () => {
  fixture.owner.lanState.mockResolvedValue({
    ...initial,
    saved: { enabled: true, interfaceName: "Ethernet", address: "192.168.1.3", port: 6792 },
    effective: null,
    active: false,
    code: "OWNER_LAN_FIREWALL",
    choices: [
      { interfaceName: "Ethernet", address: "192.168.1.3" },
      { interfaceName: "Wi-Fi", address: "10.0.0.5" },
    ],
  });
  const view = render(<ConnectionSettingsPanel />);
  await view.findByText(/Not advertising — the host is blocked on the local network/);
  expect(
    view
      .getByRole("switch", { name: "Enable nearby full host access" })
      .getAttribute("aria-checked"),
  ).toBe("true");
  expect(view.queryAllByRole("radio")).toHaveLength(0);
  fireEvent.click(view.getByRole("button", { name: "Advanced connection settings" }));
  expect(view.getAllByRole("radio")).toHaveLength(2);
});

test("reports a detected overlay network separately from nearby choices", async () => {
  fixture.owner.lanState.mockResolvedValue({
    ...initial,
    overlay: { interfaceName: "tailscale0", address: "100.101.102.103" },
  });
  const view = render(<ConnectionSettingsPanel />);
  await view.findByText(/Overlay network detected: tailscale0 · 100\.101\.102\.103/);
  expect(view.queryAllByRole("radio")).toHaveLength(0);
});

test("reports the overlay reconnect listener state honestly", async () => {
  fixture.owner.lanState.mockResolvedValue({
    ...initial,
    overlay: {
      interfaceName: "tailscale0",
      address: "100.101.102.103",
      enabled: true,
      active: true,
    },
  });
  const view = render(<ConnectionSettingsPanel />);
  await view.findByText("Overlay reconnect is active.");
  view.unmount();
  fixture.owner.lanState.mockResolvedValue({
    ...initial,
    overlay: {
      interfaceName: "tailscale0",
      address: "100.101.102.103",
      enabled: true,
      active: false,
      code: "OWNER_OVERLAY_UNAVAILABLE",
    },
  });
  const second = render(<ConnectionSettingsPanel />);
  await second.findByText(
    /Overlay reconnect is unavailable\. Make sure your VPN is connected on this computer/,
  );
});

test("shows a restart prompt when the saved overlay consent is not applied yet", async () => {
  fixture.owner.lanState.mockResolvedValue({
    ...initial,
    overlay: {
      interfaceName: "tailscale0",
      address: "100.101.102.103",
      enabled: true,
      active: false,
      code: "OWNER_OVERLAY_UNAVAILABLE",
      applied: false,
    },
    restartRequired: true,
  });
  const view = render(<ConnectionSettingsPanel />);
  await view.findByText("Restart the host to apply this change.");
});

test("a failed overlay save shows a readable message", async () => {
  fixture.owner.lanState.mockResolvedValue({
    ...initial,
    overlay: {
      interfaceName: "tailscale0",
      address: "100.101.102.103",
      enabled: false,
      active: false,
      code: "OWNER_OVERLAY_DISABLED",
    },
  });
  fixture.owner.saveOverlay.mockRejectedValue(new Error("OWNER_OVERLAY_DENIED"));
  const view = render(<ConnectionSettingsPanel />);
  const toggle = await view.findByRole("switch", { name: "Enable overlay reconnect" });
  fireEvent.click(toggle);
  await view.findByText(/Could not save overlay reconnect settings\. Try again\./);
});

test("the overlay switch persists the opt-in and applies the returned state", async () => {
  fixture.owner.lanState.mockResolvedValue({
    ...initial,
    overlay: {
      interfaceName: "tailscale0",
      address: "100.101.102.103",
      enabled: false,
      active: false,
      code: "OWNER_OVERLAY_DISABLED",
    },
  });
  fixture.owner.saveOverlay.mockResolvedValue({
    ...initial,
    overlay: {
      interfaceName: "tailscale0",
      address: "100.101.102.103",
      enabled: true,
      active: false,
      code: "OWNER_OVERLAY_UNAVAILABLE",
    },
    restartRequired: true,
  });
  const view = render(<ConnectionSettingsPanel />);
  const toggle = await view.findByRole("switch", { name: "Enable overlay reconnect" });
  fireEvent.click(toggle);
  await waitFor(() => expect(fixture.owner.saveOverlay).toHaveBeenCalledWith({ enabled: true }));
  await view.findByText(/Overlay reconnect is unavailable\. Make sure your VPN is connected/);
});

test("one set of actions saves both enabled listeners with one network and distinct ports", async () => {
  const view = render(<ConnectionSettingsPanel />);
  const ownerSwitch = view.getByRole("switch", { name: "Enable nearby full host access" });
  fireEvent.click(view.getByRole("button", { name: "Advanced connection settings" }));
  const preview = view.getByRole("switch", { name: "Enable nearby app viewing" });
  await waitFor(() => expect((preview as HTMLButtonElement).disabled).toBe(false));
  expect(view.getAllByRole("button", { name: "Refresh LAN settings" })).toHaveLength(1);
  expect(view.getAllByRole("button", { name: "Save LAN settings" })).toHaveLength(1);
  fireEvent.click(ownerSwitch);
  fireEvent.click(preview);
  expect(view.getAllByRole("radio")).toHaveLength(1);
  for (const radio of view.getAllByRole("radio", { name: /Ethernet/ })) {
    fireEvent.click(radio);
  }
  fireEvent.click(view.getByRole("button", { name: "Save LAN settings" }));
  await waitFor(() =>
    expect(fixture.owner.saveLan).toHaveBeenCalledWith({
      enabled: true,
      ...initial.choices[0],
      port: 6792,
    }),
  );
  expect(fixture.bridge.saveLan).toHaveBeenCalledWith({
    enabled: true,
    ...initial.choices[0],
    port: 6791,
  });
  expect(view.getAllByRole("button", { name: "Restart host" })).toHaveLength(1);
  expect(fixture.restart).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("button", { name: "Restart host" }));
  await waitFor(() => expect(fixture.restart).toHaveBeenCalledOnce());
  await view.findByText("Host restarted.");
});

test("separate network drafts survive disclosure changes and save independently", async () => {
  const choices = [...initial.choices, { interfaceName: "Wi-Fi", address: "10.0.0.5" }];
  fixture.owner.lanState.mockResolvedValue({
    ...initial,
    choices,
    saved: { enabled: true, ...choices[0], port: 6792 },
  });
  fixture.bridge.lanState.mockResolvedValue({
    ...initial,
    choices,
    saved: { enabled: true, ...choices[0], port: 6791 },
  });
  const view = render(<ConnectionSettingsPanel />);
  await view.findByText(/Not advertising/);
  fireEvent.click(view.getByRole("button", { name: "Advanced connection settings" }));
  expect(view.getAllByRole("radio")).toHaveLength(2);
  fireEvent.click(view.getByRole("button", { name: "Choose separate networks" }));
  fireEvent.click(view.getAllByRole("radio", { name: /Wi-Fi/ })[1]);
  fireEvent.click(view.getByRole("button", { name: "Hide advanced connection settings" }));
  fireEvent.click(view.getByRole("button", { name: "Advanced connection settings" }));
  expect(view.getAllByRole("radio", { name: /Wi-Fi/ })[1].getAttribute("aria-checked")).toBe(
    "true",
  );
  fireEvent.click(view.getByRole("button", { name: "Save LAN settings" }));
  await waitFor(() =>
    expect(fixture.owner.saveLan).toHaveBeenCalledWith({
      enabled: true,
      ...choices[0],
      port: 6792,
    }),
  );
  expect(fixture.bridge.saveLan).toHaveBeenCalledWith({ enabled: true, ...choices[1], port: 6791 });
});

test("enabling app viewing keeps host access disabled", async () => {
  const view = render(<ConnectionSettingsPanel />);
  fireEvent.click(view.getByRole("button", { name: "Advanced connection settings" }));
  await waitFor(() =>
    expect(
      (view.getByRole("switch", { name: "Enable nearby app viewing" }) as HTMLButtonElement)
        .disabled,
    ).toBe(false),
  );
  fireEvent.click(view.getByRole("switch", { name: "Enable nearby app viewing" }));
  fireEvent.click(view.getByRole("radio", { name: /Ethernet/ }));
  fireEvent.click(view.getByRole("button", { name: "Save LAN settings" }));
  await waitFor(() => expect(fixture.owner.saveLan).toHaveBeenCalledWith({ enabled: false }));
  expect(fixture.bridge.saveLan).toHaveBeenCalledWith(expect.objectContaining({ enabled: true }));
  expect(fixture.restart).not.toHaveBeenCalled();
});

test("live host status stays on while a disable draft waits for Save", async () => {
  fixture.owner.lanState.mockResolvedValue({
    ...initial,
    active: true,
    saved: { enabled: true, ...initial.choices[0], port: 6792 },
    effective: { ...initial.choices[0], port: 6792 },
  });
  const view = render(<ConnectionSettingsPanel />);
  await view.findByText(/On on Ethernet/);
  fireEvent.click(view.getByRole("switch", { name: "Enable nearby full host access" }));
  expect(view.getByText(/On on Ethernet/)).toBeTruthy();
  expect(view.getByText("Turns off when you save")).toBeTruthy();
  expect(fixture.owner.saveLan).not.toHaveBeenCalled();
});

test("invalid advanced drafts reopen their controls before any write", async () => {
  const view = render(<ConnectionSettingsPanel />);
  await waitFor(() =>
    expect(
      (view.getByRole("switch", { name: "Enable nearby full host access" }) as HTMLButtonElement)
        .disabled,
    ).toBe(false),
  );
  fireEvent.click(view.getByRole("switch", { name: "Enable nearby full host access" }));
  fireEvent.click(view.getByRole("button", { name: "Save LAN settings" }));
  expect(view.getByRole("button", { name: "Hide advanced connection settings" })).toBeTruthy();
  expect(view.getByRole("radiogroup", { name: "Host access network" })).toBeTruthy();
  expect(
    view.getByText("Select a current network address and ports from 1 to 65535."),
  ).toBeTruthy();
  expect(fixture.owner.saveLan).not.toHaveBeenCalled();
  expect(fixture.bridge.saveLan).not.toHaveBeenCalled();
});

test("keeps a launch-locked listener untouched while saving the editable listener", async () => {
  fixture.owner.lanState.mockResolvedValue({ ...initial, locked: true });
  const view = render(<ConnectionSettingsPanel />);
  await view.findByText("Controlled by host launch settings.");
  fireEvent.click(view.getByRole("button", { name: "Advanced connection settings" }));
  fireEvent.click(view.getByRole("button", { name: "Save LAN settings" }));
  await waitFor(() => expect(fixture.bridge.saveLan).toHaveBeenCalledOnce());
  expect(fixture.owner.saveLan).not.toHaveBeenCalled();
});

test("reports each failed listener accurately and allows a shared refresh to recover", async () => {
  fixture.bridge.lanState.mockRejectedValueOnce(new Error("secret"));
  fixture.owner.lanState.mockRejectedValueOnce(new Error("secret"));
  const view = render(<ConnectionSettingsPanel />);
  await view.findByText(/LAN settings unavailable. OWNER_LAN_UNAVAILABLE/);
  fireEvent.click(view.getByRole("button", { name: "Advanced connection settings" }));
  expect(view.getByText("Unavailable")).toBeTruthy();
  expect(
    (view.getByRole("button", { name: "Save LAN settings" }) as HTMLButtonElement).disabled,
  ).toBe(true);
  fireEvent.click(view.getByRole("button", { name: "Refresh LAN settings" }));
  await view.findByText("Inactive");
  expect(view.queryByText(/LAN settings unavailable/)).toBeNull();
});

test("partial save failure stays visible and is never presented as a combined success", async () => {
  fixture.bridge.saveLan.mockRejectedValueOnce(new Error("secret"));
  const view = render(<ConnectionSettingsPanel />);
  fireEvent.click(view.getByRole("button", { name: "Advanced connection settings" }));
  await waitFor(() =>
    expect(
      (view.getByRole("button", { name: "Save LAN settings" }) as HTMLButtonElement).disabled,
    ).toBe(false),
  );
  fireEvent.click(view.getByRole("button", { name: "Save LAN settings" }));
  await view.findByText(/App viewing: Could not save LAN settings. PREVIEW_ACCESS_DENIED/);
  await waitFor(() => expect(fixture.owner.saveLan).toHaveBeenCalledOnce());
  expect(view.queryByText("Local network settings saved.")).toBeNull();
});

test("unmount stops the second queued write after an in-flight save", async () => {
  let resolve!: (state: typeof initial) => void;
  fixture.bridge.saveLan.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const view = render(<ConnectionSettingsPanel />);
  fireEvent.click(view.getByRole("button", { name: "Advanced connection settings" }));
  await waitFor(() =>
    expect(
      (view.getByRole("button", { name: "Save LAN settings" }) as HTMLButtonElement).disabled,
    ).toBe(false),
  );
  fireEvent.click(view.getByRole("button", { name: "Save LAN settings" }));
  await waitFor(() => expect(fixture.bridge.saveLan).toHaveBeenCalledOnce());
  view.unmount();
  await act(async () => resolve(initial));
  expect(fixture.owner.saveLan).not.toHaveBeenCalled();
});

test("visible polling discovers Tailscale and preserves both invalid network drafts", async () => {
  vi.useFakeTimers();
  const wifi = { interfaceName: "Wi-Fi", address: "10.0.0.5" };
  const choices = [...initial.choices, wifi];
  fixture.owner.lanState.mockResolvedValue({ ...initial, choices });
  fixture.bridge.lanState.mockResolvedValue({ ...initial, choices });
  const view = render(<ConnectionSettingsPanel />);
  await act(async () => {});
  fireEvent.click(view.getByRole("button", { name: "Advanced connection settings" }));
  fireEvent.click(view.getByRole("switch", { name: "Enable nearby full host access" }));
  fireEvent.click(view.getByRole("switch", { name: "Enable nearby app viewing" }));
  fireEvent.click(view.getByRole("radio", { name: /Wi-Fi/ }));
  fireEvent.change(view.getByLabelText("Full Access LAN port"), { target: { value: "6x" } });
  fireEvent.change(view.getByLabelText("LAN preview port"), { target: { value: "8x" } });
  fixture.owner.lanState.mockResolvedValue({
    ...initial,
    choices,
    saved: { enabled: true, ...initial.choices[0], port: 7800 },
    overlay: {
      interfaceName: "Tailscale",
      address: "100.64.10.35",
      enabled: false,
      active: false,
    },
  });
  fixture.bridge.lanState.mockResolvedValue({
    ...initial,
    choices,
    saved: { enabled: true, ...initial.choices[0], port: 7900 },
  });
  await act(async () => vi.advanceTimersByTimeAsync(15_000));
  expect(view.getByText(/Overlay network detected: Tailscale/)).toBeTruthy();
  expect(view.getByText("Overlay reconnect is off.")).toBeTruthy();
  expect((view.getByLabelText("Full Access LAN port") as HTMLInputElement).value).toBe("6x");
  expect((view.getByLabelText("LAN preview port") as HTMLInputElement).value).toBe("8x");
  expect(view.getByRole("radio", { name: /Wi-Fi/ }).getAttribute("aria-checked")).toBe("true");
  fireEvent.click(view.getByRole("button", { name: "Save LAN settings" }));
  expect(
    view.getByText("Select a current network address and ports from 1 to 65535."),
  ).toBeTruthy();
  expect(fixture.owner.saveLan).not.toHaveBeenCalled();
  expect(fixture.bridge.saveLan).not.toHaveBeenCalled();
  expect(fixture.owner.saveOverlay).not.toHaveBeenCalled();
  expect(fixture.restart).not.toHaveBeenCalled();
});

test("hidden and background panels pause polling and refresh on return", async () => {
  vi.useFakeTimers();
  const panel = (visible: boolean) => (
    <PanelVisibilityProvider visible={visible}>
      <ConnectionSettingsPanel />
    </PanelVisibilityProvider>
  );
  const view = render(panel(true));
  await act(async () => {});
  expect(fixture.owner.lanState).toHaveBeenCalledOnce();
  view.rerender(panel(false));
  await act(async () => vi.advanceTimersByTimeAsync(45_000));
  expect(fixture.owner.lanState).toHaveBeenCalledOnce();
  fixture.foreground = false;
  view.rerender(panel(true));
  await act(async () => vi.advanceTimersByTimeAsync(45_000));
  expect(fixture.owner.lanState).toHaveBeenCalledOnce();
  fixture.foreground = true;
  view.rerender(panel(true));
  await act(async () => {});
  expect(fixture.owner.lanState).toHaveBeenCalledTimes(2);
  view.unmount();
  await act(async () => vi.advanceTimersByTimeAsync(45_000));
  expect(fixture.owner.lanState).toHaveBeenCalledTimes(2);
});

test("slow polls do not overlap and a retired response cannot remove a new overlay", async () => {
  vi.useFakeTimers();
  let complete!: (value: unknown) => void;
  fixture.owner.lanState.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  const panel = (visible: boolean) => (
    <PanelVisibilityProvider visible={visible}>
      <ConnectionSettingsPanel />
    </PanelVisibilityProvider>
  );
  const view = render(panel(true));
  await act(async () => vi.advanceTimersByTimeAsync(45_000));
  expect(fixture.owner.lanState).toHaveBeenCalledOnce();
  view.rerender(panel(false));
  fixture.owner.lanState.mockResolvedValue({
    ...initial,
    overlay: { interfaceName: "Tailscale", address: "100.64.10.35" },
  });
  view.rerender(panel(true));
  await act(async () => {});
  expect(view.getByText(/Overlay network detected: Tailscale/)).toBeTruthy();
  await act(async () => complete(initial));
  expect(view.getByText(/Overlay network detected: Tailscale/)).toBeTruthy();
  expect(fixture.owner.lanState).toHaveBeenCalledTimes(2);
});

test("overlay consent and manual refresh preserve an unrelated edited LAN port", async () => {
  const state = {
    ...initial,
    saved: { enabled: true, ...initial.choices[0], port: 6792 },
    overlay: { interfaceName: "Tailscale", address: "100.64.10.35", enabled: false },
  };
  fixture.owner.lanState.mockResolvedValue(state);
  fixture.owner.saveOverlay.mockResolvedValue({
    ...state,
    overlay: { ...state.overlay, enabled: true },
  });
  const view = render(<ConnectionSettingsPanel />);
  await view.findByText("Overlay reconnect is off.");
  fireEvent.click(view.getByRole("button", { name: "Advanced connection settings" }));
  fireEvent.change(view.getByLabelText("Full Access LAN port"), { target: { value: "7801" } });
  fireEvent.click(view.getByRole("switch", { name: "Enable overlay reconnect" }));
  await waitFor(() => expect(fixture.owner.saveOverlay).toHaveBeenCalledOnce());
  await view.findByText(/Overlay reconnect settings saved/);
  fireEvent.click(view.getByRole("button", { name: "Refresh LAN settings" }));
  await waitFor(() => expect(fixture.owner.lanState).toHaveBeenCalledTimes(2));
  expect((view.getByLabelText("Full Access LAN port") as HTMLInputElement).value).toBe("7801");
  fireEvent.click(view.getByRole("button", { name: "Save LAN settings" }));
  await waitFor(() =>
    expect(fixture.owner.saveLan).toHaveBeenCalledWith({ ...state.saved, port: 7801 }),
  );
});

test("stale saved address recovery reveals current networks without selecting or saving", async () => {
  const current = { interfaceName: "vEthernet (JARVIS-LAN)", address: "192.168.1.95" };
  fixture.owner.lanState.mockResolvedValue({
    ...initial,
    saved: { enabled: true, interfaceName: "Wi-Fi 3", address: "192.168.1.178", port: 6792 },
    choices: [current],
    code: "OWNER_LAN_UNAVAILABLE",
  });
  const view = render(<ConnectionSettingsPanel />);
  await view.findByText(
    "Saved Wi-Fi 3 address 192.168.1.178 is unavailable. Choose a current network address.",
  );
  expect(view.queryByRole("radio")).toBeNull();
  fireEvent.click(view.getByRole("button", { name: "Choose network address" }));
  expect(view.getByRole("radio", { name: /JARVIS-LAN/ }).getAttribute("aria-checked")).toBe(
    "false",
  );
  expect(fixture.owner.saveLan).not.toHaveBeenCalled();
  expect(fixture.restart).not.toHaveBeenCalled();
});

test("automatic reads pause across a pending remote save and cannot overwrite its result", async () => {
  vi.useFakeTimers();
  let completeSave!: (value: { owner: typeof initial; preview: typeof initial }) => void;
  let completeRead!: (value: OwnerLanState) => void;
  const saveNetwork = vi.fn(
    () =>
      new Promise<{ owner: typeof initial; preview: typeof initial }>((resolve) => {
        completeSave = resolve;
      }),
  );
  const remote = networkServices(saveNetwork);
  const read = vi.mocked(remote.owner.lanState!);
  const view = render(
    <PairDeviceServicesProvider services={remote}>
      <ConnectionSettingsPanel />
    </PairDeviceServicesProvider>,
  );
  await act(async () => {});
  read.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        completeRead = resolve;
      }),
  );
  await act(async () => vi.advanceTimersByTimeAsync(15_000));
  fireEvent.click(view.getByRole("button", { name: "Save LAN settings" }));
  await act(async () => vi.advanceTimersByTimeAsync(30_000));
  expect(read).toHaveBeenCalledTimes(2);
  expect(saveNetwork).toHaveBeenCalledOnce();
  await act(async () =>
    completeSave({ owner: { ...initial, restartRequired: true }, preview: initial }),
  );
  await act(async () => completeRead(initial));
  expect(view.getByRole("button", { name: "Restart host" })).toBeTruthy();
  expect(saveNetwork).toHaveBeenCalledOnce();
});

test("a pending combined save is retired when the retained connection scope changes", async () => {
  let complete!: (value: { owner: typeof initial; preview: typeof initial }) => void;
  const save = vi.fn(
    () =>
      new Promise<{ owner: typeof initial; preview: typeof initial }>((resolve) => {
        complete = resolve;
      }),
  );
  const original = networkServices(save);
  const replacement = networkServices(vi.fn());
  vi.mocked(replacement.owner.lanState!).mockResolvedValue({
    ...initial,
    overlay: { interfaceName: "Tailscale", address: "100.64.10.35" },
  });
  const panel = (services: PairDeviceServices, visible: boolean) => (
    <PairDeviceServicesProvider services={services}>
      <PanelVisibilityProvider visible={visible}>
        <ConnectionSettingsPanel />
      </PanelVisibilityProvider>
    </PairDeviceServicesProvider>
  );
  const view = render(panel(original, true));
  await waitFor(() => expect(original.owner.lanState).toHaveBeenCalledOnce());
  await turnOnNearbyAccess(view);
  fireEvent.click(view.getByRole("button", { name: "Advanced connection settings" }));
  fireEvent.click(view.getByRole("radio", { name: /Ethernet/ }));
  fireEvent.change(view.getByLabelText("Full Access LAN port"), { target: { value: "7801" } });
  fireEvent.click(view.getByRole("button", { name: "Save LAN settings" }));
  expect(save).toHaveBeenCalledOnce();
  view.rerender(panel(replacement, false));
  view.rerender(panel(replacement, true));
  await view.findByText(/Overlay network detected: Tailscale/);
  await act(async () =>
    complete({ owner: { ...initial, restartRequired: true }, preview: initial }),
  );
  expect(view.getByText(/Overlay network detected: Tailscale/)).toBeTruthy();
  expect((view.getByLabelText("Full Access LAN port") as HTMLInputElement).value).toBe("7801");
  expect(view.queryByRole("button", { name: "Restart host" })).toBeNull();
  expect(
    (view.getByRole("button", { name: "Save LAN settings" }) as HTMLButtonElement).disabled,
  ).toBe(false);
  expect(view.getByText(/The result could not be confirmed/)).toBeTruthy();
  expect(replacement.saveNetwork).not.toHaveBeenCalled();
});

test("late status reads preserve edits made after the read started", async () => {
  vi.useFakeTimers();
  const state = { ...initial, saved: { enabled: true, ...initial.choices[0], port: 6792 } };
  fixture.owner.lanState.mockResolvedValue(state);
  const view = render(<ConnectionSettingsPanel />);
  await act(async () => {});
  let complete!: (value: unknown) => void;
  fixture.owner.lanState.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  await act(async () => vi.advanceTimersByTimeAsync(15_000));
  fireEvent.click(view.getByRole("button", { name: "Advanced connection settings" }));
  fireEvent.change(view.getByLabelText("Full Access LAN port"), { target: { value: "7801" } });
  await act(async () => complete({ ...state, saved: { ...state.saved, port: 7900 } }));
  expect((view.getByLabelText("Full Access LAN port") as HTMLInputElement).value).toBe("7801");
});

test("stale selection with no eligible addresses gives network recovery without a selection action", async () => {
  fixture.owner.lanState.mockResolvedValue({
    ...initial,
    saved: { enabled: true, interfaceName: "Wi-Fi 3", address: "192.168.1.178", port: 6792 },
    choices: [],
    code: "OWNER_LAN_UNAVAILABLE",
  });
  const view = render(<ConnectionSettingsPanel />);
  await view.findByText(/Connect this computer to a local network, then refresh/);
  expect(view.queryByRole("button", { name: "Choose network address" })).toBeNull();
  expect(fixture.owner.saveLan).not.toHaveBeenCalled();
});

test("the Local network section links to remote access without the relay", async () => {
  const view = render(<ConnectionSettingsPanel />);
  await waitFor(() => expect(fixture.owner.lanState).toHaveBeenCalled());
  const link = view.getByTestId("connection-settings-self-hosted-link");
  expect(link.textContent).toContain("Remote access without the relay");
  expect(link.textContent).toContain("Set up your own connection");
});

test("a connected computer that cannot send its settings says what to do, then recovers", async () => {
  const remote = networkServices(vi.fn());
  vi.mocked(remote.owner.lanState!).mockRejectedValueOnce(new Error("secret"));
  vi.mocked(remote.preview.lanState!).mockRejectedValueOnce(new Error("secret"));
  const view = render(
    <PairDeviceServicesProvider services={remote}>
      <ConnectionSettingsPanel />
    </PairDeviceServicesProvider>,
  );
  for (const code of ["OWNER_LAN_UNAVAILABLE", "PREVIEW_ACCESS_UNAVAILABLE"])
    await view.findByText(
      new RegExp(`could not send its network settings. Reconnect and try again.*[(]${code}[)]`),
    );
  expect(view.queryByText(/secret/)).toBeNull();
  fireEvent.click(view.getByRole("button", { name: "Refresh LAN settings" }));
  await waitFor(() => expect(view.queryByText(/LAN settings unavailable/)).toBeNull());
});
