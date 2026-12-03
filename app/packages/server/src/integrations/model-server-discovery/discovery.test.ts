import { describe, expect, test, vi } from "vitest";
import type { LocalModelCatalogResult } from "@getpaseo/protocol/local-model-catalog";
import {
  discoverModelServers,
  enumerateLanHosts,
  isPrivateIpv4,
  privateIpv4Interfaces,
  type ModelServerDiscoveryEnvironment,
} from "./discovery.js";

function connected(
  address: string,
  provider: "ollama" | "openai" = "ollama",
): LocalModelCatalogResult {
  const root = address.replace(/\/v1$/, "");
  return {
    models: [
      {
        key: `${root}/v1#m`,
        modelId: "m",
        displayName: "M",
        provider,
        baseUrl: `${root}/v1`,
        location: root.includes("127.0.0.1") || root.includes("[::1]") ? "computer" : "network",
        capabilities: {},
        status: "available",
      },
    ],
    servers: [
      {
        provider,
        baseUrl: `${root}/v1`,
        location: root.includes("127.0.0.1") || root.includes("[::1]") ? "computer" : "network",
        status: "connected",
      },
    ],
  };
}

const offline: LocalModelCatalogResult = {
  models: [],
  servers: [{ provider: "openai", baseUrl: "http://x/v1", location: "network", status: "offline" }],
};

function environment(
  overrides: Partial<ModelServerDiscoveryEnvironment> = {},
): ModelServerDiscoveryEnvironment {
  return {
    listPrivateIpv4: () => [],
    resolveLocalHostname: async () => [],
    probe: async () => offline,
    ...overrides,
  };
}

describe("model server discovery bounds", () => {
  test("classifies RFC 1918 addresses only", () => {
    expect(isPrivateIpv4("10.0.0.5")).toBe(true);
    expect(isPrivateIpv4("172.16.4.4")).toBe(true);
    expect(isPrivateIpv4("192.168.1.1")).toBe(true);
    expect(isPrivateIpv4("172.32.0.1")).toBe(false);
    expect(isPrivateIpv4("8.8.8.8")).toBe(false);
    expect(isPrivateIpv4("169.254.1.1")).toBe(false);
  });

  test("enumerates private hosts within the cap and skips own/network/broadcast", () => {
    const interfaces = privateIpv4Interfaces({
      en0: [
        {
          address: "192.168.1.10",
          netmask: "255.255.255.0",
          family: "IPv4",
          internal: false,
        } as never,
      ],
      utun0: [
        { address: "10.0.0.1", netmask: "255.255.255.0", family: "IPv4", internal: true } as never,
      ],
      en1: [
        { address: "8.8.8.8", netmask: "255.255.255.0", family: "IPv4", internal: false } as never,
      ],
    });
    expect(interfaces).toHaveLength(1);
    const { hosts, truncated } = enumerateLanHosts(interfaces, 4);
    expect(hosts).toEqual(["192.168.1.1", "192.168.1.2", "192.168.1.3", "192.168.1.4"]);
    expect(truncated).toBe(true);
  });

  test("probes the private hosts on every port and returns only reachable candidates", async () => {
    const probe = vi.fn(async (connection: { address: string }) =>
      connection.address === "http://192.168.1.2:11434" ? connected(connection.address) : offline,
    );
    const result = await discoverModelServers(
      environment({
        listPrivateIpv4: () => [
          { interfaceName: "en0", address: "192.168.1.10", netmask: "255.255.255.0" },
        ],
        probe,
      }),
      { ports: [11434], maxHosts: 4, concurrency: 2, lan: true },
    );
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]).toMatchObject({
      host: "192.168.1.2",
      port: 11434,
      source: "lan",
      provider: "ollama",
      status: "reachable",
      modelCount: 1,
    });
    expect(result.candidates[0]?.models.map((item) => item.modelId)).toEqual(["m"]);
    expect(probe).toHaveBeenCalledTimes(4);
  });

  test("bounds concurrency", async () => {
    let active = 0;
    let peak = 0;
    const probe = async (_connection: { address: string }) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 2));
      active -= 1;
      return offline;
    };
    await discoverModelServers(
      environment({
        listPrivateIpv4: () => [
          { interfaceName: "en0", address: "192.168.1.10", netmask: "255.255.255.0" },
        ],
        probe,
      }),
      { ports: [11434], maxHosts: 8, concurrency: 2 },
    );
    expect(peak).toBeLessThanOrEqual(2);
  });

  test("stops at the total deadline without probing", async () => {
    const probe = vi.fn(async () => offline);
    const result = await discoverModelServers(
      environment({
        listPrivateIpv4: () => [
          { interfaceName: "en0", address: "192.168.1.10", netmask: "255.255.255.0" },
        ],
        probe,
      }),
      { ports: [11434], maxHosts: 4, deadlineMs: 0 },
    );
    expect(result.deadlineReached).toBe(true);
    expect(result.scannedHosts).toBe(0);
    expect(probe).not.toHaveBeenCalled();
    expect(result.diagnostics.map((entry) => entry.code)).toContain("MODEL_DISCOVERY_DEADLINE");
  });

  test("resolves an opted-in .local host name and reports an unresolved one", async () => {
    const seen: string[] = [];
    const result = await discoverModelServers(
      environment({
        resolveLocalHostname: async (hostname) => {
          seen.push(hostname);
          return hostname === "workstation.local" ? ["192.168.1.50"] : [];
        },
        probe: async (connection) => {
          if (connection.address === "http://192.168.1.50:11434")
            return connected(connection.address);
          return offline;
        },
      }),
      { lan: false, localHostnames: ["workstation.local", "missing.local"], ports: [11434] },
    );
    expect(seen).toEqual(["workstation.local", "missing.local"]);
    expect(result.candidates[0]).toMatchObject({ host: "192.168.1.50", source: "local-hostname" });
    expect(result.diagnostics.map((entry) => entry.code)).toContain(
      "MODEL_DISCOVERY_LOCAL_UNRESOLVED",
    );
  });

  test("browses mDNS only when opted in and probes the advertised port", async () => {
    const browseMdns = vi.fn(async () => [
      {
        type: "_ollama._tcp",
        instance: "rig",
        host: "rig.local",
        port: 11434,
        addresses: [],
        txt: {},
      },
    ]);
    const probe = vi.fn(async (connection: { address: string }) =>
      connection.address === "http://192.168.1.60:11434" ? connected(connection.address) : offline,
    );
    const off = await discoverModelServers(
      environment({ browseMdns, resolveLocalHostname: async () => ["192.168.1.60"], probe }),
      { lan: false, ports: [11434] },
    );
    expect(browseMdns).not.toHaveBeenCalled();
    expect(off.candidates).toHaveLength(0);

    const on = await discoverModelServers(
      environment({ browseMdns, resolveLocalHostname: async () => ["192.168.1.60"], probe }),
      { lan: false, mdns: true, ports: [11434] },
    );
    expect(browseMdns).toHaveBeenCalledWith(expect.any(Array), expect.any(Number));
    expect(on.candidates[0]).toMatchObject({ host: "192.168.1.60", port: 11434, source: "mdns" });
  });

  test("records an mDNS diagnostic when the browser is unavailable", async () => {
    const result = await discoverModelServers(environment(), { lan: false, mdns: true });
    expect(result.diagnostics.map((entry) => entry.code)).toEqual([
      "MODEL_DISCOVERY_MDNS_UNAVAILABLE",
    ]);
  });
});
