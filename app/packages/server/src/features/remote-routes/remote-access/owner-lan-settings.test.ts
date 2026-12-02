import { expect, test, vi } from "vitest";
import type { NetworkInterfaceInfo } from "node:os";
import { OwnerLanSettings } from "./owner-lan-settings.js";

type Stored =
  | { enabled: false }
  | { enabled: true; interfaceName: string; address: string; port: number };

const eligible = {
  Ethernet: [
    { address: "192.168.1.20", netmask: "255.255.255.0", family: "IPv4", internal: false },
  ] as NetworkInterfaceInfo[],
};
const loopbackOnly = {
  Loopback: [
    { address: "127.0.0.1", netmask: "255.0.0.0", family: "IPv4", internal: true },
  ] as NetworkInterfaceInfo[],
};

test("uses one network sample per settings read and detects loss on the next read", () => {
  const sample = vi.fn().mockReturnValueOnce(eligible).mockReturnValue(loopbackOnly);
  const settings = new OwnerLanSettings({
    read: () => undefined,
    save: () => {},
    withdraw: async () => {},
    available: () => true,
    environment: {},
    interfaces: sample,
  });
  expect(settings.state().effective?.address).toBe("192.168.1.20");
  expect(sample).toHaveBeenCalledTimes(1);
  expect(settings.state()).toMatchObject({
    effective: null,
    choices: [],
    code: "OWNER_LAN_NO_INTERFACE",
  });
  expect(sample).toHaveBeenCalledTimes(2);
});

test("disabled default selection does not enumerate interfaces", () => {
  const sample = vi.fn(() => eligible);
  const settings = new OwnerLanSettings({
    read: () => undefined,
    save: () => {},
    withdraw: async () => {},
    available: () => false,
    environment: { PASEO_LAN_DISCOVERY: "0" },
    interfaces: sample,
  });
  expect(settings.selection()).toBeNull();
  expect(sample).not.toHaveBeenCalled();
});

function fixture(options: {
  read: () => Stored | undefined;
  environment?: NodeJS.ProcessEnv;
  interfaces?: Record<string, NetworkInterfaceInfo[]>;
  available?: boolean;
  overlay?: () => { enabled: boolean; active: boolean; code?: string; applied?: boolean };
  saveOverlay?: (enabled: boolean) => void | Promise<void>;
}) {
  const saved: Stored[] = [];
  const settings = new OwnerLanSettings({
    read: options.read,
    save: (input) => saved.push(input),
    withdraw: async () => {},
    available: () => options.available ?? true,
    environment: options.environment ?? {},
    interfaces: () => options.interfaces ?? eligible,
    overlay: options.overlay,
    saveOverlay: options.saveOverlay,
  });
  return { settings, saved };
}

test("an unset owner LAN setting defaults to enabled on an eligible interface", async () => {
  const { settings } = fixture({ read: () => undefined });
  expect(settings.selection()).toEqual({
    interfaceName: "Ethernet",
    address: "192.168.1.20",
    port: 6792,
  });
  const state = settings.state();
  expect(state.saved).toEqual({
    enabled: true,
    interfaceName: "Ethernet",
    address: "192.168.1.20",
    port: 6792,
  });
  expect(state.defaulted).toBe(true);
  expect(state.active).toBe(true);
  expect(state.restartRequired).toBe(false);
  const bound: unknown[] = [];
  const listener = await settings.start(async (selection) => {
    bound.push(selection);
    return { close: async () => {} };
  });
  expect(bound).toHaveLength(1);
  expect(listener).not.toBeNull();
});

test("an explicit false stays off and never advertises", async () => {
  const { settings } = fixture({ read: () => ({ enabled: false }) });
  expect(settings.selection()).toBeNull();
  const state = settings.state();
  expect(state.saved).toEqual({ enabled: false });
  expect(state.defaulted).toBe(false);
  expect(state.code).toBe("OWNER_LAN_DISABLED");
  const bind = async () => {
    throw new Error("must not bind");
  };
  expect(await settings.start(bind)).toBeNull();
});

test("an explicit true keeps its stored selection", () => {
  const stored: Stored = {
    enabled: true,
    interfaceName: "Ethernet",
    address: "192.168.1.20",
    port: 6800,
  };
  const { settings } = fixture({ read: () => stored });
  expect(settings.selection()).toEqual(stored);
  const state = settings.state();
  expect(state.saved).toEqual(stored);
  expect(state.defaulted).toBe(false);
  expect(state.restartRequired).toBe(false);
});

test("PASEO_LAN_DISCOVERY=0 is a hard kill switch for the unset default", async () => {
  const { settings } = fixture({
    read: () => undefined,
    environment: { PASEO_LAN_DISCOVERY: "0" },
  });
  expect(settings.selection()).toBeNull();
  expect(settings.state().code).toBe("OWNER_LAN_DISCOVERY_DISABLED");
  // No explicit choice was stored, so it is still the unset/defaulted state.
  expect(settings.state().defaulted).toBe(true);
  expect(await settings.start(async () => ({ close: async () => {} }))).toBeNull();
});

test("loopback-only hosts are never advertised by the default", () => {
  const { settings } = fixture({ read: () => undefined, interfaces: loopbackOnly });
  expect(settings.selection()).toBeNull();
  const state = settings.state();
  expect(state.code).toBe("OWNER_LAN_NO_INTERFACE");
  expect(state.saved).toEqual({ enabled: false });
});

test("turning the setting off then on writes an explicit stored value each time", async () => {
  let stored: Stored | undefined;
  const settings = new OwnerLanSettings({
    read: () => stored,
    save: (input) => {
      stored = input;
    },
    withdraw: async () => {},
    available: () => true,
    environment: {},
    interfaces: () => eligible,
  });
  await settings.save({ enabled: false });
  expect(stored).toEqual({ enabled: false });
  expect(settings.selection()).toBeNull();
  await settings.save({
    enabled: true,
    interfaceName: "Ethernet",
    address: "192.168.1.20",
    port: 6792,
  });
  expect(stored).toEqual({
    enabled: true,
    interfaceName: "Ethernet",
    address: "192.168.1.20",
    port: 6792,
  });
});

test("a blocked listener reports the firewall reason instead of a healthy state", () => {
  const { settings } = fixture({ read: () => undefined, available: false });
  settings.markUnavailable("OWNER_LAN_FIREWALL");
  const state = settings.state();
  expect(state.effective).not.toBeNull();
  expect(state.active).toBe(false);
  expect(state.code).toBe("OWNER_LAN_FIREWALL");
  expect(state.restartRequired).toBe(true);
});

test("a detected overlay network is reported without becoming a nearby choice", () => {
  const { settings } = fixture({
    read: () => undefined,
    interfaces: {
      ...eligible,
      tailscale0: [
        { address: "100.101.102.103", netmask: "255.255.255.255", family: "IPv4", internal: false },
      ] as NetworkInterfaceInfo[],
    },
  });
  const state = settings.state();
  expect(state.overlay).toEqual({
    interfaceName: "tailscale0",
    address: "100.101.102.103",
    enabled: false,
    active: false,
    code: "OWNER_OVERLAY_DISABLED",
  });
  expect(state.choices).toEqual([{ interfaceName: "Ethernet", address: "192.168.1.20" }]);
  expect(state.effective).toEqual({
    interfaceName: "Ethernet",
    address: "192.168.1.20",
    port: 6792,
  });
});

test("an overlay-only host reports no nearby interface and still reports the overlay", () => {
  const { settings } = fixture({
    read: () => undefined,
    interfaces: {
      tailscale0: [
        { address: "100.101.102.103", netmask: "255.255.255.255", family: "IPv4", internal: false },
      ] as NetworkInterfaceInfo[],
    },
  });
  const state = settings.state();
  expect(state.overlay).toEqual({
    interfaceName: "tailscale0",
    address: "100.101.102.103",
    enabled: false,
    active: false,
    code: "OWNER_OVERLAY_DISABLED",
  });
  expect(state.choices).toEqual([]);
  expect(state.effective).toBeNull();
  expect(state.code).toBe("OWNER_LAN_NO_INTERFACE");
});

test("the overlay listener state is reported separately from nearby eligibility", () => {
  const { settings } = fixture({
    read: () => undefined,
    interfaces: {
      ...eligible,
      tailscale0: [
        { address: "100.101.102.103", netmask: "255.255.255.255", family: "IPv4", internal: false },
      ] as NetworkInterfaceInfo[],
    },
    overlay: () => ({ enabled: true, active: false, code: "OWNER_OVERLAY_UNAVAILABLE" }),
  });
  const state = settings.state();
  expect(state.overlay).toEqual({
    interfaceName: "tailscale0",
    address: "100.101.102.103",
    enabled: true,
    active: false,
    code: "OWNER_OVERLAY_UNAVAILABLE",
  });
  expect(state.choices).toEqual([{ interfaceName: "Ethernet", address: "192.168.1.20" }]);
  expect(state.effective).toEqual({
    interfaceName: "Ethernet",
    address: "192.168.1.20",
    port: 6792,
  });
});

test("overlay consent saves and reports a restart until the listener applies it", async () => {
  const saved: boolean[] = [];
  let enabled = false;
  const { settings } = fixture({
    read: () => undefined,
    interfaces: {
      ...eligible,
      tailscale0: [
        { address: "100.101.102.103", netmask: "255.255.255.255", family: "IPv4", internal: false },
      ] as NetworkInterfaceInfo[],
    },
    overlay: () => ({
      enabled,
      active: false,
      code: enabled ? "OWNER_OVERLAY_UNAVAILABLE" : "OWNER_OVERLAY_DISABLED",
      applied: false,
    }),
    saveOverlay: (value) => {
      saved.push(value);
      enabled = value;
    },
  });
  const state = await settings.saveOverlay({ enabled: true });
  expect(saved).toEqual([true]);
  expect(state.overlay?.enabled).toBe(true);
  expect(state.restartRequired).toBe(true);
  await expect(settings.saveOverlay({ enabled: "yes" })).rejects.toThrow();
  await expect(settings.saveOverlay({})).rejects.toThrow();
});

test("overlay consent is refused when the host cannot persist it", async () => {
  const { settings } = fixture({ read: () => undefined });
  await expect(settings.saveOverlay({ enabled: true })).rejects.toThrow("OWNER_OVERLAY_DENIED");
});

test("no overlay network is reported as null", () => {
  const { settings } = fixture({ read: () => undefined });
  expect(settings.state().overlay).toBeNull();
});

test("an adapter chosen as the VPN is never offered or advertised for Nearby access", () => {
  const vpn = {
    zt0: [
      { address: "10.147.17.5", netmask: "255.255.255.0", family: "IPv4", internal: false },
    ] as NetworkInterfaceInfo[],
  };
  const settings = new OwnerLanSettings({
    read: () => undefined,
    save: () => {},
    withdraw: async () => {},
    available: () => false,
    environment: {},
    interfaces: () => vpn,
    adapters: {
      network: () => ({ interfaceName: "zt0", address: "10.147.17.5" }),
      restartRequired: () => false,
      reservedInterfaces: () => ["zt0"],
      request: async () => ({}),
    },
  });
  expect(settings.selection()).toBeNull();
  expect(settings.state()).toMatchObject({ effective: null, choices: [] });
  expect(() =>
    settings.validate({
      enabled: true,
      interfaceName: "zt0",
      address: "10.147.17.5",
      port: 6792,
    }),
  ).toThrow("OWNER_LAN_UNAVAILABLE");
});
