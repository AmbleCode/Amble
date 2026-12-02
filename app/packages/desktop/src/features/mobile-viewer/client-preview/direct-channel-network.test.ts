import { expect, test, vi } from "vitest";

const openPinned = vi.hoisted(() => vi.fn());
vi.mock("../../../daemon/encrypted-relay.js", () => ({ openPinnedEncryptedChannel: openPinned }));
vi.mock("node:os", () => ({
  networkInterfaces: () => ({
    Ethernet: [
      {
        address: "10.0.0.3",
        netmask: "255.255.255.0",
        family: "IPv4",
        mac: "",
        internal: false,
        cidr: "10.0.0.3/24",
      },
    ],
  }),
}));

test("direct preview passes the attached LAN source to the encrypted socket", async () => {
  openPinned.mockRejectedValueOnce(new Error("fixture"));
  const { openDirectPreviewChannel } = await import("./direct-channel.js");
  const offer = {
    version: 2 as const,
    serverId: "server",
    daemonPublicKeyB64: "key",
    direct: { kind: "lan-e2ee-v1" as const, address: "10.0.0.81", port: 51760 },
  };
  await expect(openDirectPreviewChannel(offer, offer.direct)).rejects.toThrow("fixture");
  expect(openPinned).toHaveBeenCalledWith(
    expect.anything(),
    "ws://10.0.0.81:51760/api/client-preview/direct",
    undefined,
    { localAddress: "10.0.0.3" },
  );
});

test("an overlay endpoint does not reuse a LAN source address", async () => {
  openPinned.mockRejectedValueOnce(new Error("fixture"));
  const { openDirectPreviewChannel } = await import("./direct-channel.js");
  const overlay = { kind: "lan-e2ee-v1" as const, address: "100.101.102.103", port: 6791 };
  await expect(
    openDirectPreviewChannel(
      { version: 2, serverId: "server", daemonPublicKeyB64: "key", overlay },
      overlay,
    ),
  ).rejects.toThrow("fixture");
  expect(openPinned).toHaveBeenLastCalledWith(
    expect.anything(),
    "ws://100.101.102.103:6791/api/client-preview/direct",
    undefined,
    {},
  );
});
