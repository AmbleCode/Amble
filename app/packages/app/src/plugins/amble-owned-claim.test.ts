import { describe, expect, it } from "vitest";
import type { ActiveConnection } from "@/runtime/host-runtime";
import { trustsAmbleOwnedClaim } from "./amble-owned-claim";

const local = { status: "resolved", serverId: "mine" } as const;
const socket: ActiveConnection = { type: "directSocket", endpoint: "/tmp/a", display: "socket" };
const pipe: ActiveConnection = { type: "directPipe", endpoint: "amble-pipe", display: "pipe" };
const relay: ActiveConnection = { type: "relay", endpoint: "relay:443", display: "relay" };
function tcp(endpoint: string): ActiveConnection {
  return { type: "directTcp", endpoint, display: endpoint };
}

describe("trusting a computer's claim that a plugin is Amble's own", () => {
  it("believes the computer the desktop app runs itself", () => {
    for (const connection of [socket, pipe, tcp("localhost:6777"), tcp("127.0.0.1:6777")]) {
      expect(trustsAmbleOwnedClaim({ serverId: "mine", local, connection })).toBe(true);
    }
  });

  it("does not believe any other computer", () => {
    for (const connection of [socket, tcp("localhost:6777"), relay]) {
      expect(trustsAmbleOwnedClaim({ serverId: "other", local, connection })).toBe(false);
    }
  });

  it("does not believe this computer's name over a connection that leaves the machine", () => {
    for (const connection of [relay, tcp("192.168.1.20:6777"), null]) {
      expect(trustsAmbleOwnedClaim({ serverId: "mine", local, connection })).toBe(false);
    }
  });

  it("believes nothing without a desktop computer, and waits while finding it", () => {
    const input = { serverId: "mine", connection: socket };
    expect(trustsAmbleOwnedClaim({ ...input, local: { status: "resolved", serverId: null } })).toBe(
      false,
    );
    expect(trustsAmbleOwnedClaim({ ...input, local: { status: "error" } })).toBe(false);
    expect(trustsAmbleOwnedClaim({ ...input, local: { status: "loading" } })).toBeNull();
  });
});
