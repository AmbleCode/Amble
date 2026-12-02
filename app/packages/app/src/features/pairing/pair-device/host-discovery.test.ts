import { describe, expect, it } from "vitest";
import { nearbyHosts } from "./host-discovery";

describe("nearby host validation", () => {
  it("retains only known OS hints without rejecting older or unknown computers", () => {
    const hosts = nearbyHosts(
      ["macos", "windows", "linux", "unknown", undefined].map((platform, index) => ({
        name: `Host ${index}`,
        address: `192.168.1.${20 + index}`,
        port: 6777,
        transport: "http",
        platform,
      })),
    );
    expect(hosts.map((host) => host.platform)).toEqual([
      "macos",
      "windows",
      "linux",
      undefined,
      undefined,
    ]);
    expect(hosts).toHaveLength(5);
  });
  it("keeps bounded private IPv4 hosts and removes duplicates", () => {
    expect(
      nearbyHosts([
        { name: "Desk\n", address: "192.168.1.20", port: 6777, transport: "http" },
        { name: "duplicate", address: "192.168.1.20", port: 6777, transport: "http" },
        { name: "public", address: "8.8.8.8", port: 6777, transport: "http" },
      ]),
    ).toEqual([{ name: "Desk", baseUrl: "http://192.168.1.20:6777", transport: "http" }]);
  });
});
