import { expect, test, vi } from "vitest";
import { createOwnerRelaySocket } from "./transport.js";
vi.mock("./store.js", () => ({
  ownerConnections: () => [
    {
      offer: {
        kind: "amble-owner-lan-v1",
        serverId: "host",
        daemonPublicKeyB64: "key",
        endpoint: { address: "192.168.1.2", port: 6792 },
      },
      credential: "credential",
    },
  ],
}));
vi.mock("./owner-channel.js", () => ({
  openOwnerChannel: async () => {
    throw new Error("E2EE_UPDATE_REQUIRED");
  },
}));
test("desktop owner socket preserves upgrade close code and diagnostic", async () => {
  const socket = createOwnerRelaySocket("host", "192.168.1.2:6792");
  const error = vi.fn();
  const close = vi.fn();
  socket.on("error", error);
  socket.on("close", close);
  await vi.waitFor(() => expect(close).toHaveBeenCalledWith(4004, "E2EE_UPDATE_REQUIRED"));
  expect(error.mock.calls[0]?.[0]?.message).toBe("E2EE_UPDATE_REQUIRED");
});
