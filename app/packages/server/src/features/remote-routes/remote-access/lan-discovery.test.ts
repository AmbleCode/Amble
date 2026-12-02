import { describe, expect, it } from "vitest";
import { asksForAmble, discoveryPacket } from "./lan-discovery.js";

describe("LAN discovery metadata", () => {
  it("builds a bounded packet without enrollment data", () => {
    const packet = discoveryPacket("0123456789ab", "Amble host", "192.168.1.8", 6777);
    expect(packet.length).toBeLessThan(1500);
    expect(packet.toString("utf8")).toContain("transport=http");
    let platform = "linux";
    if (process.platform === "darwin") platform = "macos";
    else if (process.platform === "win32") platform = "windows";
    expect(packet.toString("utf8")).toContain(`platform=${platform}`);
    expect(packet.toString("utf8")).not.toContain("code");
  });

  it("accepts a standard DNS-SD question for the Amble service", () => {
    const packet = Buffer.alloc(12 + 22 + 4);
    packet.writeUInt16BE(1, 4);
    let offset = 12;
    for (const label of ["_originai", "_tcp", "local"]) {
      const bytes = Buffer.from(label);
      packet[offset++] = bytes.length;
      bytes.copy(packet, offset);
      offset += bytes.length;
    }
    packet[offset++] = 0;
    packet.writeUInt16BE(12, offset);
    packet.writeUInt16BE(1, offset + 2);
    expect(asksForAmble(packet, ["_originai._tcp.local"])).toBe(true);
  });
});
