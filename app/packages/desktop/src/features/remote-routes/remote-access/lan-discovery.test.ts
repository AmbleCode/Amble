import { describe, expect, it } from "vitest";
import { parseDiscoveryResponse } from "./lan-discovery.js";

function dnsName(value: string): Buffer {
  return Buffer.concat([
    ...value.split(".").map((label) => {
      const bytes = Buffer.from(label);
      return Buffer.concat([Buffer.from([bytes.length]), bytes]);
    }),
    Buffer.from([0]),
  ]);
}

function dnsRecord(owner: string, type: number, data: Buffer): Buffer {
  const header = Buffer.alloc(10);
  header.writeUInt16BE(type, 0);
  header.writeUInt16BE(1, 2);
  header.writeUInt32BE(120, 4);
  header.writeUInt16BE(data.length, 8);
  return Buffer.concat([dnsName(owner), header, data]);
}

describe("desktop LAN discovery parser", () => {
  it.each([undefined, "macos", "windows", "linux", "unknown"])(
    "reads optional OS metadata %s without requiring it from older hosts",
    (platform) => {
      const instance = "Amble-0123456789ab._originai._tcp.local";
      const host = "amble-0123456789ab.local";
      const srv = Buffer.alloc(6);
      srv.writeUInt16BE(6777, 4);
      const txt = Buffer.concat([
        Buffer.from([3]),
        Buffer.from("v=1"),
        Buffer.from([14]),
        Buffer.from("transport=http"),
        Buffer.from(["name=Amble test".length]),
        Buffer.from("name=Amble test"),
        ...(platform
          ? [Buffer.from([`platform=${platform}`.length]), Buffer.from(`platform=${platform}`)]
          : []),
      ]);
      const records = [
        dnsRecord("_originai._tcp.local", 12, dnsName(instance)),
        dnsRecord(instance, 33, Buffer.concat([srv, dnsName(host)])),
        dnsRecord(instance, 16, txt),
        dnsRecord(host, 1, Buffer.from([192, 168, 1, 20])),
      ];
      const header = Buffer.alloc(12);
      header.writeUInt16BE(0x8400, 2);
      header.writeUInt16BE(records.length, 6);
      const result = parseDiscoveryResponse(Buffer.concat([header, ...records]));
      expect(result).toEqual([
        {
          name: "Amble test",
          address: "192.168.1.20",
          port: 6777,
          transport: "http",
          ...(["macos", "windows", "linux"].includes(platform ?? "") ? { platform } : {}),
        },
      ]);
    },
  );
});
