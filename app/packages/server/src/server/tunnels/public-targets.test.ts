import { describe, expect, test } from "vitest";
import { refusePublicTunnelTarget } from "../network-tunnel/index.js";
import { TunnelManager, type RegisteredTunnelProvider } from "./manager.js";

const ownAddresses = ["192.168.1.20", "fd12:3456::20"];
const resolveHost = async (host: string) => {
  if (host === "my-pc") return [{ address: "192.168.1.20", family: 4 as const }];
  if (host === "localhost") return [{ address: "127.0.0.1", family: 4 as const }];
  throw new Error("ENOTFOUND");
};
const refusal = (host: string, port: number) =>
  refusePublicTunnelTarget(host, port, [7001, 7002], { resolveHost, ownAddresses });

describe("public tunnel targets", () => {
  test.each([
    ["127.0.0.1", 7001],
    ["localhost", 7002],
    ["::1", 6777],
    ["0.0.0.0", 6767],
    ["192.168.1.20", 7001],
    ["::ffff:192.168.1.20", 7002],
    ["FD12:3456:0:0:0:0:0:20", 7001],
    ["my-pc", 6777],
    ["127.0.0.1", 6791],
    ["192.168.1.20", 6792],
    ["unknown-name", 7001],
    ["169.254.169.254", 80],
  ])("refuses %s port %i", async (host, port) => {
    expect(await refusal(host, port)).not.toBeNull();
  });

  test.each([
    ["127.0.0.1", 3000],
    ["192.168.1.20", 3000],
    ["192.168.1.99", 7001],
    ["unknown-name", 3000],
  ])("allows %s port %i", async (host, port) => {
    expect(await refusal(host, port)).toBeNull();
  });
});

function managerWith(refuseTarget: (host: string, port: number) => Promise<string | null>) {
  const opened: number[] = [];
  const provider: RegisteredTunnelProvider = {
    id: "fake",
    label: "Fake",
    pluginId: "fake",
    status: async () => ({ status: "available" }),
    open: (_id, target) => {
      opened.push(target.port);
      return { close: async () => undefined };
    },
  };
  const manager = new TunnelManager({ refuseTarget });
  manager.registerProvider(provider);
  return { manager, opened };
}

const request = { id: "one", providerId: "fake", host: "127.0.0.1", port: 7001 };

describe("the tunnel manager asks before a provider sees a target", () => {
  test("a declined target reaches no provider and keeps no exposure", async () => {
    const { manager, opened } = managerWith(async () => "not allowed");
    await expect(manager.expose(request)).rejects.toMatchObject({ code: "invalid_target" });
    expect(opened).toEqual([]);
    expect(manager.listExposures()).toEqual([]);
  });

  test("closing while the target is being checked cancels the exposure", async () => {
    let allow!: (value: null) => void;
    const { manager, opened } = managerWith(
      () => new Promise<null>((resolve) => (allow = resolve)),
    );
    const pending = manager.expose(request);
    const closed = manager.close("one");
    allow(null);
    await expect(pending).rejects.toMatchObject({ code: "aborted" });
    await closed;
    expect(opened).toEqual([]);
    expect(manager.listExposures()).toEqual([]);
  });
});
