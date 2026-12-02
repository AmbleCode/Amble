import { expect, test, vi } from "vitest";
import { OwnerLanSettings } from "./owner-lan-settings.js";
import { PreviewLanSettings } from "../../mobile-viewer/client-preview/index.js";

for (const Settings of [OwnerLanSettings, PreviewLanSettings]) {
  const selection = {
    enabled: true as const,
    interfaceName: "Ethernet",
    address: "192.168.1.2",
    port: 6792,
  };
  const fixture = () =>
    new Settings({
      read: () => selection,
      save: () => {},
      withdraw: async () => {},
      available: () => false,
      environment: {},
      interfaces: () => ({
        Ethernet: [
          {
            address: selection.address,
            family: "IPv4",
            netmask: "255.255.255.0",
            internal: false,
            mac: "00:11:22:33:44:55",
            cidr: "192.168.1.2/24",
          },
        ],
      }),
    });
  test(`${Settings.name} cannot start after disable during host startup`, async () => {
    const settings = fixture();
    await settings.save({ enabled: false });
    const bind = vi.fn();
    expect(await settings.start(bind)).toBeNull();
    expect(bind).not.toHaveBeenCalled();
  });
  test(`${Settings.name} closes a late listener before returning it after disable`, async () => {
    const settings = fixture();
    const listener = { close: vi.fn(async () => {}) };
    let bound!: (value: typeof listener) => void;
    const starting = settings.start(
      () =>
        new Promise((resolve) => {
          bound = resolve;
        }),
    );
    await settings.save({ enabled: false });
    bound(listener);
    expect(await starting).toBeNull();
    expect(listener.close).toHaveBeenCalledOnce();
  });
}
