import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const moduleFile = (path: string) =>
  readFileSync(new URL(`../../../../modules/amble-wake/${path}`, import.meta.url), "utf8");

describe("AmbleWake native module contract", () => {
  it("validates bounded destinations and sends the fixed packet on the fixed ports", () => {
    const android = moduleFile("android/src/main/java/org/amble/wake/AmbleWakeModule.kt");
    expect(android).toContain('Name("AmbleWake")');
    expect(android).toContain('Regex("^([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$")');
    expect(android).toContain("a == 10");
    expect(android).toContain("a == 172 && b in 16..31");
    expect(android).toContain("a == 192 && b == 168");
    expect(android).toContain("a == 169 && b == 254");
    expect(android).toContain('value == "255.255.255.255"');
    expect(android).toContain('value.equals("ff02::1", ignoreCase = true)');
    expect(android).toContain("(bytes[0].toInt() and 1) == 0");
    expect(android).toContain("destinations.size <= 32");
    expect(android).toContain("ByteArray(102)");
    expect(android).toContain("0xff.toByte()");
    expect(android).toContain("intArrayOf(9, 7)");
    expect(android).toContain("socket.broadcast = true");
    expect(android).toContain("interfaceAddress.broadcast");
    expect(android).toContain('InetAddress.getByName("ff02::1")');
    expect(android).toContain("MulticastSocket()");
    expect(android).toContain("require(anySent)");

    const ios = moduleFile("ios/AmbleWakeModule.swift");
    expect(ios).toContain('Name("AmbleWake")');
    expect(ios).toContain("SO_BROADCAST");
    expect(ios).toContain("ports: [UInt16] = [9, 7]");
    expect(ios).toContain('value == "255.255.255.255"');
    expect(ios).toContain('value.lowercased() == "ff02::1"');
    expect(ios).toContain("destinations.count <= 32");
    expect(ios).toContain("repeating: 255, count: 6");
    expect(ios).toContain("repeating: bytes, count: 16");
    expect(ios).toContain("getifaddrs");
    expect(ios).toContain("IPV6_MULTICAST_IF");
    expect(ios).toContain('inet_pton(AF_INET6, "ff02::1"');
    expect(ios).toContain("sentIPv4 || sentIPv6");
  });

  it("does not carry the retired host-discovery capability", () => {
    for (const path of [
      "android/src/main/java/org/amble/wake/AmbleWakeModule.kt",
      "ios/AmbleWakeModule.swift",
    ]) {
      const source = moduleFile(path);
      expect(source).not.toContain("discoverHosts");
      expect(source).not.toContain("AmbleHostBrowser");
    }
  });

  it("is packaged and autolinked like amble-client-preview", () => {
    const config = JSON.parse(moduleFile("expo-module.config.json")) as {
      platforms: string[];
      apple: { modules: string[] };
      android: { modules: string[] };
    };
    expect(config.platforms).toEqual(["apple", "android"]);
    expect(config.apple.modules).toEqual(["AmbleWakeModule"]);
    expect(config.android.modules).toEqual(["org.amble.wake.AmbleWakeModule"]);

    expect(moduleFile("android/build.gradle")).toContain('namespace "org.amble.wake"');
    expect(moduleFile("ios/AmbleWake.podspec")).toContain("s.name           = 'AmbleWake'");
    expect(moduleFile("src/AmbleWakeModule.ts")).toContain("requireOptionalNativeModule");
    expect(moduleFile("src/AmbleWakeModule.web.ts")).toContain("null");
  });
});
