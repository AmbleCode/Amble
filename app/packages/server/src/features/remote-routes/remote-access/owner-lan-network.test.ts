import { expect, test } from "vitest";
import type { NetworkInterfaceInfo } from "node:os";
import {
  defaultOwnerLanSelection,
  selectedOwnerLan,
  allowsOwnerLanPeer,
  ownerLanSelection,
} from "./owner-lan-network.js";
const selection = { interfaceName: "chosen", address: "192.168.2.4" };
const interfaces = {
  chosen: [
    { address: selection.address, netmask: "255.255.255.0", family: "IPv4", internal: false },
  ] as NetworkInterfaceInfo[],
};
test("only exact selected address and same-subnet private peers are eligible", () => {
  expect(allowsOwnerLanPeer(selection, selection.address, "192.168.2.12", interfaces)).toBe(true);
  for (const peer of [
    undefined,
    "127.0.0.1",
    "::ffff:192.168.2.12",
    "192.168.3.12",
    "192.168.2.0",
    "192.168.2.255",
    "8.8.8.8",
    "0.0.0.0",
    "224.0.0.1",
  ])
    expect(allowsOwnerLanPeer(selection, selection.address, peer, interfaces)).toBe(false);
  expect(allowsOwnerLanPeer(selection, "192.168.2.5", "192.168.2.12", interfaces)).toBe(false);
  expect(allowsOwnerLanPeer(selection, selection.address, "192.168.2.12", {})).toBe(false);
});
test("selection fails closed for missing/internal interfaces and malformed masks", () => {
  expect(() => selectedOwnerLan(selection, {})).toThrow();
  for (const netmask of ["0.0.0.0", "255.0.255.0", "255.255.255.255"])
    expect(() =>
      selectedOwnerLan(selection, { chosen: [{ ...interfaces.chosen[0]!, netmask }] }),
    ).toThrow();
  expect(() =>
    selectedOwnerLan(selection, { chosen: [{ ...interfaces.chosen[0]!, internal: true }] }),
  ).toThrow();
});
test("LAN is opt-in with stable bounded port; incomplete configuration cannot enable it", () => {
  expect(ownerLanSelection({})).toBeNull();
  expect(
    ownerLanSelection({
      AMBLE_OWNER_LAN_INTERFACE: "chosen",
      AMBLE_OWNER_LAN_ADDRESS: selection.address,
    }),
  ).toEqual({ ...selection, port: 6792 });
  for (const env of [
    { AMBLE_OWNER_LAN_ADDRESS: selection.address },
    { AMBLE_OWNER_LAN_PORT: "0" },
    {
      AMBLE_OWNER_LAN_INTERFACE: "chosen",
      AMBLE_OWNER_LAN_ADDRESS: selection.address,
      AMBLE_OWNER_LAN_PORT: "65536",
    },
  ])
    expect(() => ownerLanSelection(env)).toThrow();
});
test("default selection prefers a physical adapter over a virtual one", () => {
  const found = defaultOwnerLanSelection({
    "vEthernet (Default Switch)": [
      { address: "172.20.0.1", netmask: "255.255.240.0", family: "IPv4", internal: false },
    ] as NetworkInterfaceInfo[],
    Ethernet: [
      { address: "192.168.1.20", netmask: "255.255.255.0", family: "IPv4", internal: false },
    ] as NetworkInterfaceInfo[],
  });
  expect(found).toEqual({ interfaceName: "Ethernet", address: "192.168.1.20", port: 6792 });
});
test("default selection ignores loopback and non-private addresses", () => {
  expect(
    defaultOwnerLanSelection({
      Loopback: [
        { address: "127.0.0.1", netmask: "255.0.0.0", family: "IPv4", internal: true },
      ] as NetworkInterfaceInfo[],
      Ethernet: [
        { address: "8.8.8.8", netmask: "255.255.255.0", family: "IPv4", internal: false },
      ] as NetworkInterfaceInfo[],
    }),
  ).toBeNull();
});
test("default selection is deterministic for equally ranked adapters", () => {
  const networks = {
    "Wi-Fi": [
      { address: "10.0.0.5", netmask: "255.255.255.0", family: "IPv4", internal: false },
    ] as NetworkInterfaceInfo[],
    Ethernet: [
      { address: "192.168.1.20", netmask: "255.255.255.0", family: "IPv4", internal: false },
    ] as NetworkInterfaceInfo[],
  };
  expect(defaultOwnerLanSelection(networks)?.interfaceName).toBe("Ethernet");
  expect(defaultOwnerLanSelection(networks, 7000)?.port).toBe(7000);
});
