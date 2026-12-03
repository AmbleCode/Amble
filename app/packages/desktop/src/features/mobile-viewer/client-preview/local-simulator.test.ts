import { beforeEach, expect, test, vi } from "vitest";
const fixture = vi.hoisted(() => ({
  status: vi.fn(),
  instance: vi.fn(),
  identity: vi.fn(),
  socket: vi.fn(),
  open: vi.fn(),
}));
vi.mock("../../../daemon/daemon-manager.js", () => ({
  resolveDesktopDaemonStatus: fixture.status,
}));
vi.mock("@getpaseo/server/daemon-control", () => ({
  resolveDaemonInstancePath: () => "/selected/home/lyre.pid",
}));
vi.mock("node:fs", () => ({
  statSync: () => ({ size: 256, isFile: () => true }),
  readFileSync: () => JSON.stringify(fixture.instance()),
}));
vi.mock("./local-channel.js", () => ({
  readSelectedLocalPreviewOffer: fixture.identity,
  matchingRtcLocalSocket: fixture.socket,
  openLocalNativePreviewChannel: fixture.open,
}));
import { localSimulatorConnection } from "./local-simulator.js";
const offer = {
  serverId: "local",
  daemonPublicKeyB64: "key",
  relayEndpoint: "relay.invalid",
  relayUseTls: true,
};
beforeEach(() => {
  fixture.status.mockReset().mockResolvedValue({
    status: "running",
    serverId: "local",
    home: "/selected/home",
    pid: 42,
    startedAt: "stamp",
  });
  fixture.instance.mockReset().mockReturnValue({ pid: 42, startedAt: "stamp", serverId: "local" });
  fixture.identity.mockReset().mockResolvedValue({ socketPath: "/selected/socket", offer });
  fixture.socket.mockReset().mockResolvedValue("/selected/socket");
  fixture.open.mockReset().mockResolvedValue({});
});
test("remote computers never acquire the process-selected local owner authority", async () => {
  expect(await localSimulatorConnection("remote")).toBeUndefined();
  expect(fixture.identity).not.toHaveBeenCalled();
  expect(fixture.open).not.toHaveBeenCalled();
});
test("identity substitution and daemon replacement fail closed", async () => {
  fixture.identity.mockResolvedValueOnce({
    socketPath: "/selected/socket",
    offer: { ...offer, serverId: "other" },
  });
  await expect(localSimulatorConnection("local")).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  const local = await localSimulatorConnection("local");
  expect(local?.isCurrent()).toBe(true);
  fixture.instance.mockReturnValue({ pid: 43, startedAt: "stamp", serverId: "local" });
  expect(local?.isCurrent()).toBe(false);
  await expect(local?.openChannel(offer)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(fixture.open).not.toHaveBeenCalled();
});
test("every native open reattests the pinned OS socket and rejects another host key", async () => {
  const local = await localSimulatorConnection("local");
  await expect(local?.openChannel({ ...offer, daemonPublicKeyB64: "other" })).rejects.toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
  fixture.socket.mockResolvedValueOnce("/another/socket");
  await expect(local?.openChannel(offer)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  await local?.openChannel(offer);
  expect(fixture.open).toHaveBeenCalledExactlyOnceWith("/selected/socket", offer, undefined);
});
