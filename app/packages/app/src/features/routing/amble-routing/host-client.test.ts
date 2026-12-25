import { describe, expect, it } from "vitest";
import { createHostAmbleRoutingClient, toRoutingError } from "./host-client";
import { AmbleRoutingError } from "./types";

describe("toRoutingError", () => {
  it("treats a denied RPC as denied, carrying the host code", () => {
    const denied = Object.assign(new Error("denied"), { code: "permission_denied" });
    const error = toRoutingError(denied);
    expect(error).toMatchObject({ kind: "denied", code: "permission_denied" });
  });

  it("does not call a request timeout offline", () => {
    const timeout = Object.assign(new Error("timed out"), {
      name: "DaemonConnectionError",
      code: "DAEMON_REQUEST_TIMEOUT",
    });
    expect(toRoutingError(timeout).kind).toBe("unknown");
  });

  it("calls a lost connection offline", () => {
    const lost = Object.assign(new Error("lost"), {
      name: "DaemonConnectionError",
      code: "DAEMON_CONNECTION_LOST",
    });
    expect(toRoutingError(lost).kind).toBe("offline");
  });

  it("keeps unknown failures as failed", () => {
    expect(toRoutingError(new Error("x")).kind).toBe("failed");
    expect(toRoutingError("x").kind).toBe("failed");
  });
});

describe("host response errors", () => {
  const daemon = (error: { code: string; message: string }) => ({
    getAmbleRoutingList: async () => ({ list: null, error }),
    saveAmbleRoutingList: async () => ({ list: null, error }),
    getAmbleRoutingUsage: async () => ({ error }),
  });

  it.each([
    ["AMBLE_ROUTING_REVISION_CONFLICT", "conflict"],
    ["AMBLE_ROUTING_SAVE_FAILED", "failed"],
    ["AMBLE_ROUTING_INVALID_LIST", "failed"],
    // The service exists but cannot run (for example a damaged list file): never "update".
    ["AMBLE_ROUTING_UNAVAILABLE", "failed"],
  ] as const)("maps %s to %s and keeps the code", async (code, kind) => {
    const client = createHostAmbleRoutingClient(daemon({ code, message: "m" }));
    const failure = await client.getList().catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(AmbleRoutingError);
    expect(failure).toMatchObject({ kind, code, message: "m" });
  });
});
