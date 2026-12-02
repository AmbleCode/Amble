import { describe, expect, test } from "vitest";
import { selectLanSourceAddress } from "./lan-interface.js";

const interfaces = {
  Ethernet: [
    {
      address: "10.0.0.3",
      netmask: "255.255.255.0",
      family: "IPv4" as const,
      mac: "",
      internal: false,
      cidr: "10.0.0.3/24",
    },
  ],
  Tailscale: [
    {
      address: "100.64.10.34",
      netmask: "255.255.255.255",
      family: "IPv4" as const,
      mac: "",
      internal: false,
      cidr: "100.64.10.34/32",
    },
  ],
};

describe("selectLanSourceAddress", () => {
  test("selects the attached LAN address despite an overlay interface", () => {
    expect(selectLanSourceAddress("10.0.0.81", interfaces)).toBe("10.0.0.3");
  });

  test("does not bind an unrelated destination to an arbitrary adapter", () => {
    expect(selectLanSourceAddress("192.168.50.7", interfaces)).toBeUndefined();
  });

  test("rejects malformed and internal entries", () => {
    expect(
      selectLanSourceAddress("10.0.0.81", {
        Loopback: [
          {
            address: "10.0.0.1",
            netmask: "255.255.255.0",
            family: "IPv4",
            mac: "",
            internal: true,
            cidr: "10.0.0.1/24",
          },
        ],
      }),
    ).toBeUndefined();
    expect(selectLanSourceAddress("not-an-ip", interfaces)).toBeUndefined();
  });

  test("ignores broad or non-contiguous masks and public destinations", () => {
    expect(
      selectLanSourceAddress("10.0.0.81", {
        Overlay: [
          {
            ...interfaces.Tailscale[0]!,
            address: "10.1.2.3",
            netmask: "0.0.0.0",
          },
          {
            ...interfaces.Tailscale[0]!,
            address: "10.2.2.3",
            netmask: "255.0.255.0",
          },
        ],
        Ethernet: interfaces.Ethernet,
      }),
    ).toBe("10.0.0.3");
    expect(selectLanSourceAddress("8.8.8.8", interfaces)).toBeUndefined();
  });

  test("denies an ambiguous most-specific match", () => {
    expect(
      selectLanSourceAddress("10.0.0.81", {
        A: [{ ...interfaces.Ethernet[0]!, address: "10.0.0.3" }],
        B: [{ ...interfaces.Ethernet[0]!, address: "10.0.0.4" }],
      }),
    ).toBeUndefined();
  });
});
