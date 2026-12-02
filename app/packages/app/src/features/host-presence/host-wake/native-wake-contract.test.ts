import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const moduleFile = (path: string) =>
  readFileSync(new URL(`../../../../modules/amble-wake/${path}`, import.meta.url), "utf8");

describe("AmbleWake native module contract", () => {
  it("sends three fixed 102-byte magic packets to UDP port 9 with broadcast on", () => {
    const android = moduleFile("android/src/main/java/org/amble/wake/AmbleWakeModule.kt");
    expect(android).toContain('Name("AmbleWake")');
    expect(android).toContain('Regex("^([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$")');
    expect(android).toContain("octets[0] == 10");
    expect(android).toContain("octets[0] == 172 && octets[1] in 16..31");
    expect(android).toContain("octets[0] == 192 && octets[1] == 168");
    expect(android).toContain("octets[0] == 169 && octets[1] == 254");
    expect(android).toContain("(bytes[0].toInt() and 1) == 0");
    expect(android).toContain("ByteArray(102)");
    expect(android).toContain("0xff.toByte()");
    expect(android).toContain("socket.broadcast = true");
    expect(android).toMatch(/repeat\(3\).*9\)/s);

    const ios = moduleFile("ios/AmbleWakeModule.swift");
    expect(ios).toContain('Name("AmbleWake")');
    expect(ios).toContain("SO_BROADCAST");
    expect(ios).toContain("UInt16(9).bigEndian");
    expect(ios).toContain("repeating: 255, count: 6");
    expect(ios).toContain("repeating: bytes, count: 16");
    expect(ios).toContain("0..<3");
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
