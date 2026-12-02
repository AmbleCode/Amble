import { expect, test } from "vitest";
import {
  isAppleRemoteDesktopPlatform,
  isSpecificAppStreamAvailable,
  isLanActiveConnection,
  remoteAppBlockReason,
} from "./policy";

test("only iOS is treated as the Apple remote-desktop platform", () => {
  expect(isAppleRemoteDesktopPlatform("ios")).toBe(true);
  expect(isAppleRemoteDesktopPlatform("android")).toBe(false);
  expect(isAppleRemoteDesktopPlatform("web")).toBe(false);
});

test("specific-app streaming is available on iPhone and the existing clients", () => {
  expect(isSpecificAppStreamAvailable("ios")).toBe(true);
  expect(isSpecificAppStreamAvailable("android")).toBe(true);
  expect(isSpecificAppStreamAvailable("web")).toBe(true);
  expect(isSpecificAppStreamAvailable("electron")).toBe(true);
});

test("local sockets, pipes, loopback and private-range direct TCP are LAN", () => {
  expect(isLanActiveConnection({ type: "directSocket", endpoint: "/tmp/daemon.sock" })).toBe(true);
  expect(isLanActiveConnection({ type: "directPipe", endpoint: "\\\\.\\pipe\\daemon" })).toBe(true);
  expect(isLanActiveConnection({ type: "directTcp", endpoint: "127.0.0.1:6767" })).toBe(true);
  expect(isLanActiveConnection({ type: "directTcp", endpoint: "192.168.1.20:6792" })).toBe(true);
  expect(isLanActiveConnection({ type: "directTcp", endpoint: "10.0.0.5:6767" })).toBe(true);
  expect(isLanActiveConnection({ type: "directTcp", endpoint: "host.local:6767" })).toBe(true);
});

test("relay, remote SSH and off-network direct TCP are not LAN, and missing input fails closed", () => {
  expect(isLanActiveConnection({ type: "relay", endpoint: "relay.lyrestudio.net" })).toBe(false);
  expect(isLanActiveConnection({ type: "remoteSsh", endpoint: "host.example.com" })).toBe(false);
  expect(isLanActiveConnection({ type: "directTcp", endpoint: "203.0.113.7:6767" })).toBe(false);
  expect(isLanActiveConnection(null)).toBe(false);
  expect(isLanActiveConnection(undefined)).toBe(false);
});

test("offline wins over the LAN rule, and the LAN rule only binds Apple", () => {
  expect(remoteAppBlockReason({ connected: false, appleLanOnly: true, connection: null })).toBe(
    "offline",
  );
  expect(
    remoteAppBlockReason({
      connected: true,
      appleLanOnly: true,
      connection: { type: "relay", endpoint: "relay.lyrestudio.net" },
    }),
  ).toBe("lan_required");
  expect(
    remoteAppBlockReason({
      connected: true,
      appleLanOnly: true,
      connection: { type: "directTcp", endpoint: "192.168.1.2:6767" },
    }),
  ).toBeNull();
  expect(
    remoteAppBlockReason({
      connected: true,
      appleLanOnly: false,
      connection: { type: "relay", endpoint: "relay.lyrestudio.net" },
    }),
  ).toBeNull();
});
