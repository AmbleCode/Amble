import { expect, it, vi } from "vitest";
import type { NearbyHost } from "./host-discovery-base";

const fixture = vi.hoisted(() => ({
  start: vi.fn(async () => {}),
  stop: vi.fn(async () => {}),
  listen: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("@/desktop/host", () => ({
  getDesktopHost: () => ({
    network: {
      discoverHosts: async () => [],
      startDiscovery: fixture.start,
      stopDiscovery: fixture.stop,
      onDiscoveryUpdate: (handler: (value: unknown) => void) => {
        fixture.listen(handler);
        return fixture.remove;
      },
    },
  }),
}));
import { subscribeNearbyHosts } from "./host-discovery.web";

it("validates streamed discovery payloads and releases the bridge subscription", () => {
  const hosts: NearbyHost[][] = [];
  const unsubscribe = subscribeNearbyHosts((found) => hosts.push(found));
  expect(fixture.start).toHaveBeenCalledTimes(1);
  const handler = fixture.listen.mock.calls[0]![0] as (value: unknown) => void;
  handler([
    { name: "Office", address: "192.168.1.20", port: 6792, transport: "http" },
    { name: "public", address: "8.8.8.8", port: 6792, transport: "http" },
    { name: "Office", address: "192.168.1.20", port: 6792, transport: "http" },
  ]);
  expect(hosts.at(-1)).toEqual([
    { name: "Office", baseUrl: "http://192.168.1.20:6792", transport: "http" },
  ]);
  unsubscribe();
  expect(fixture.remove).toHaveBeenCalledTimes(1);
  expect(fixture.stop).toHaveBeenCalledTimes(1);
});
