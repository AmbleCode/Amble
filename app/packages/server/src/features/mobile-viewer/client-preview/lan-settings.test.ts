import { expect, test, vi } from "vitest";
import type { networkInterfaces } from "node:os";
import { PreviewLanSettings } from "./lan-settings.js";

const selected = {
  enabled: true as const,
  interfaceName: "Ethernet",
  address: "192.168.1.3",
  port: 6791,
};
const interfaces: ReturnType<typeof networkInterfaces> = {
  Ethernet: [
    {
      address: selected.address,
      family: "IPv4",
      internal: false,
      netmask: "255.255.255.0",
      mac: "00:11:22:33:44:55",
      cidr: "192.168.1.3/24",
    },
  ],
};
test("uses one network sample per state operation and revalidates the next operation", () => {
  const sample = vi.fn().mockReturnValueOnce(interfaces).mockReturnValue({});
  const settings = new PreviewLanSettings({
    read: () => selected,
    save: () => {},
    withdraw: async () => {},
    available: () => true,
    environment: {},
    interfaces: sample,
  });
  const { enabled: _enabled, ...effective } = selected;
  expect(settings.state().effective).toStrictEqual(effective);
  expect(sample).toHaveBeenCalledTimes(1);
  expect(settings.state()).toMatchObject({
    effective: null,
    choices: [],
    code: "PREVIEW_ACCESS_UNAVAILABLE",
  });
  expect(sample).toHaveBeenCalledTimes(2);
});
function fixture(environment: NodeJS.ProcessEnv = {}) {
  let saved: { enabled: false } | typeof selected = { enabled: false };
  let active = false;
  const save = vi.fn((input: typeof saved) => {
    saved = input;
  });
  const withdraw = vi.fn(async () => {
    active = false;
  });
  const deps = {
    read: () => saved,
    save,
    withdraw,
    available: () => active,
    environment,
    interfaces: () => interfaces,
  };
  return {
    deps,
    settings: new PreviewLanSettings(deps),
    save,
    withdraw,
    activate: () => {
      active = true;
    },
  };
}
test("default is disabled; only selected startup config activates after restart", async () => {
  const f = fixture();
  expect(f.settings.selection()).toBeNull();
  expect(f.settings.state().choices).toEqual([
    { interfaceName: "Ethernet", address: selected.address },
  ]);
  await f.settings.save(selected);
  expect(f.settings.selection()).toBeNull();
  expect(f.settings.state()).toMatchObject({ active: false, restartRequired: true });
  const restarted = new PreviewLanSettings(f.deps);
  expect(restarted.selection()).toEqual(selected);
  f.activate();
  expect(restarted.state().active).toBe(true);
  await restarted.save({ enabled: false });
  expect(f.withdraw).toHaveBeenCalledTimes(2);
  expect(restarted.state()).toMatchObject({ active: false, saved: { enabled: false } });
});
test("an unset preview choice follows owner LAN, while explicit off stays off", async () => {
  let saved: { enabled: false } | undefined;
  let owner: { interfaceName: string; address: string; port: number } | null = {
    interfaceName: selected.interfaceName,
    address: selected.address,
    port: 6792,
  };
  const deps = {
    read: () => saved,
    ownerLanSelection: () => owner,
    save: (input: { enabled: false }) => {
      saved = input;
    },
    withdraw: async () => {},
    available: () => true,
    environment: {},
    interfaces: () => interfaces,
  };
  expect(new PreviewLanSettings(deps).selection()).toEqual({
    interfaceName: selected.interfaceName,
    address: selected.address,
    port: 6791,
  });
  owner = null;
  expect(new PreviewLanSettings(deps).selection()).toBeNull();
  owner = { interfaceName: selected.interfaceName, address: selected.address, port: 6792 };
  saved = { enabled: false };
  expect(new PreviewLanSettings(deps).selection()).toBeNull();
});
test("rejects stale interfaces, public/wildcard addresses, malformed port and unknown keys", async () => {
  const f = fixture();
  for (const invalid of [
    { ...selected, interfaceName: "missing" },
    { ...selected, address: "0.0.0.0" },
    { ...selected, address: "8.8.8.8" },
    { ...selected, port: 0 },
    { ...selected, port: 65536 },
    { ...selected, public: true },
  ])
    await expect(f.settings.save(invalid)).rejects.toThrow();
  expect(f.save).not.toHaveBeenCalled();
  expect(f.withdraw).not.toHaveBeenCalled();
});
test("partial operator override fails closed and locks saved selection", async () => {
  const f = fixture({ AMBLE_PREVIEW_LAN_PORT: "6791" });
  expect(() => f.settings.selection()).toThrow("PREVIEW_ACCESS_UNAVAILABLE");
  expect(f.settings.state()).toMatchObject({
    locked: true,
    effective: null,
    code: "PREVIEW_ACCESS_UNAVAILABLE",
  });
  await expect(f.settings.save(selected)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
});
test("valid operator override wins without writing saved config", () => {
  const f = fixture({
    AMBLE_PREVIEW_LAN_INTERFACE: "Ethernet",
    AMBLE_PREVIEW_LAN_ADDRESS: selected.address,
  });
  expect(f.settings.selection()).toEqual({
    interfaceName: "Ethernet",
    address: selected.address,
    port: 6791,
  });
  expect(f.settings.state().locked).toBe(true);
  expect(f.save).not.toHaveBeenCalled();
});
test("failed persistence does not withdraw active access", async () => {
  const f = fixture();
  f.activate();
  f.save.mockImplementation(() => {
    throw new Error("disk");
  });
  await expect(f.settings.save(selected)).rejects.toThrow("disk");
  expect(f.withdraw).not.toHaveBeenCalled();
  expect(f.settings.state().active).toBe(true);
});
