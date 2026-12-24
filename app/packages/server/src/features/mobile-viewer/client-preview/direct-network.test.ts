import { expect, test } from "vitest";
import type { NetworkInterfaceInfo } from "node:os";
import {
  selectedPreviewLan,
  allowsPreviewLanPeer,
  previewLanSelection,
  selectedPreviewOverlay,
  allowsPreviewOverlayPeer,
} from "./direct-network.js";
const selection = { interfaceName: "chosen", address: "192.168.2.4" };
const interfaces = {
  chosen: [
    { address: selection.address, netmask: "255.255.255.0", family: "IPv4", internal: false },
  ] as NetworkInterfaceInfo[],
};
test("only exact selected address and same-subnet private peers are eligible", () => {
  expect(allowsPreviewLanPeer(selection, selection.address, "192.168.2.12", interfaces)).toBe(true);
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
    expect(allowsPreviewLanPeer(selection, selection.address, peer, interfaces)).toBe(false);
  expect(allowsPreviewLanPeer(selection, "192.168.2.5", "192.168.2.12", interfaces)).toBe(false);
  expect(allowsPreviewLanPeer(selection, selection.address, "192.168.2.12", {})).toBe(false);
});
test("selection fails closed for missing/internal interfaces and malformed masks", () => {
  expect(() => selectedPreviewLan(selection, {})).toThrow();
  for (const netmask of ["0.0.0.0", "255.0.255.0", "255.255.255.255"])
    expect(() =>
      selectedPreviewLan(selection, { chosen: [{ ...interfaces.chosen[0]!, netmask }] }),
    ).toThrow();
  expect(() =>
    selectedPreviewLan(selection, { chosen: [{ ...interfaces.chosen[0]!, internal: true }] }),
  ).toThrow();
});
test("LAN is opt-in with stable bounded port; incomplete configuration cannot enable it", () => {
  expect(previewLanSelection({})).toBeNull();
  expect(
    previewLanSelection({
      AMBLE_PREVIEW_LAN_INTERFACE: "chosen",
      AMBLE_PREVIEW_LAN_ADDRESS: selection.address,
    }),
  ).toEqual({ ...selection, port: 6791 });
  for (const env of [
    { AMBLE_PREVIEW_LAN_ADDRESS: selection.address },
    { AMBLE_PREVIEW_LAN_PORT: "0" },
    {
      AMBLE_PREVIEW_LAN_INTERFACE: "chosen",
      AMBLE_PREVIEW_LAN_ADDRESS: selection.address,
      AMBLE_PREVIEW_LAN_PORT: "65536",
    },
  ])
    expect(() => previewLanSelection(env)).toThrow();
});
const overlay = { interfaceName: "Tailscale", address: "100.101.102.103" };
const overlayInterfaces = {
  Tailscale: [
    {
      address: overlay.address,
      netmask: "255.192.0.0",
      family: "IPv4",
      internal: false,
    },
  ] as NetworkInterfaceInfo[],
};
test("owner overlay preview needs a tailnet adapter and an RFC 6598 address", () => {
  expect(selectedPreviewOverlay(overlay, overlayInterfaces)).toEqual({
    address: overlay.address,
    port: 6791,
  });
  for (const candidate of [
    { ...overlay, interfaceName: "Wi-Fi" },
    { ...overlay, address: "10.0.0.2" },
    { ...overlay, address: "192.168.2.4" },
    { ...overlay, address: "8.8.8.8" },
  ])
    expect(() => selectedPreviewOverlay(candidate, overlayInterfaces)).toThrow();
  expect(() => selectedPreviewOverlay(overlay, {})).toThrow();
  expect(() =>
    selectedPreviewOverlay(overlay, {
      Tailscale: [{ ...overlayInterfaces.Tailscale[0]!, internal: true }],
    }),
  ).toThrow();
});
test("overlay peers must share 100.64/10 and connect to the selected address", () => {
  expect(allowsPreviewOverlayPeer(overlay, overlay.address, "100.64.0.9", overlayInterfaces)).toBe(
    true,
  );
  for (const peer of [undefined, "10.0.0.2", "192.168.2.12", "8.8.8.8", "100.128.0.1"])
    expect(allowsPreviewOverlayPeer(overlay, overlay.address, peer, overlayInterfaces)).toBe(false);
  expect(
    allowsPreviewOverlayPeer(overlay, "100.101.102.104", "100.64.0.9", overlayInterfaces),
  ).toBe(false);
});
