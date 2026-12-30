import { expect, it, vi } from "vitest";
import { currentLocalTarget, resolveLocalConnection } from "./local-connection";

it("uses the running host's owner endpoint, whatever it listens on", async () => {
  const input = await resolveLocalConnection("approved-home", {
    readInstance: vi.fn(async () => ({ listen: "127.0.0.1:6767" })) as never,
    readEndpoint: vi.fn(async () => "/run/fixture/owner.sock"),
  });
  expect(input).toEqual({
    url: "ws://localhost/ws",
    local: {
      home: "approved-home",
      listen: "unix:///run/fixture/owner.sock",
      socketPath: "/run/fixture/owner.sock",
    },
  });
});

it("follows a Windows pipe name that changed when the host restarted", async () => {
  const readEndpoint = vi.fn().mockResolvedValueOnce("\\\\.\\pipe\\paseo-owner-first");
  readEndpoint.mockResolvedValueOnce("\\\\.\\pipe\\paseo-owner-second");
  expect((await currentLocalTarget({ home: "home" }, readEndpoint)).socketPath).toMatch(/first$/);
  expect((await currentLocalTarget({ home: "home" }, readEndpoint)).socketPath).toMatch(/second$/);
});

it("refuses a stopped host and a host without an owner endpoint, never using TCP", async () => {
  for (const [instance, endpoint] of [
    [{ listen: "127.0.0.1:6768" }, null],
    [null, "/run/fixture/owner.sock"],
  ] as const) {
    await expect(
      resolveLocalConnection("home", {
        readInstance: vi.fn(async () => instance) as never,
        readEndpoint: vi.fn(async () => endpoint),
      }),
    ).rejects.toThrow(/AMBLE_LOCAL_/);
  }
});
