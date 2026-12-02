import { expect, test } from "vitest";
import { requiredPermissionForInbound } from "../../authorization/operation-permissions.js";
import { resolveAndValidateTunnelDestination } from "./destination-policy.js";

const loopback = async () => [{ address: "127.0.0.1", family: 4 as const }];

test.each(["127.0.0.1", "127.9.9.9", "0.0.0.0", "[::1]", "[::]", "[::ffff:127.0.0.1]", "localhost"])(
  "a tunnel cannot reach a daemon port on %s",
  async (host) => {
    for (const port of [6777, 6767, 4321]) {
      const result = await resolveAndValidateTunnelDestination(host, port, loopback, [4321]);
      expect(result).toMatchObject({ ok: false, code: "policy_denied" });
    }
  },
);

test("development servers and other computers stay reachable", async () => {
  expect(await resolveAndValidateTunnelDestination("localhost", 5173, loopback)).toMatchObject({
    ok: true,
  });
  expect(await resolveAndValidateTunnelDestination("192.168.1.20", 6777, loopback)).toMatchObject({
    ok: true,
  });
});

test("only an Owner may ask for a tunnel ticket", () => {
  expect(
    requiredPermissionForInbound({
      type: "network.tunnel.create_ticket.request",
      requestId: "r",
    }),
  ).toBe("daemon.manage");
});
