import { describe, expect, it } from "vitest";
import type { SessionInboundMessage } from "@getpaseo/protocol/messages";
import { isPeerCoordinationEnabled, isPeerInboundMessage } from "./feature-gate.js";

function message(type: SessionInboundMessage["type"]): SessionInboundMessage {
  return { type } as SessionInboundMessage;
}

describe("isPeerCoordinationEnabled", () => {
  it("is off unless the env gate is exactly 1", () => {
    expect(isPeerCoordinationEnabled({ env: {} })).toBe(false);
    expect(isPeerCoordinationEnabled({ env: { PASEO_PEER_COORDINATION: "true" } })).toBe(false);
    expect(isPeerCoordinationEnabled({ env: { PASEO_PEER_COORDINATION: "1" } })).toBe(true);
  });
});

describe("isPeerInboundMessage", () => {
  it("recognizes all five connection request types", () => {
    const types: Array<SessionInboundMessage["type"]> = [
      "peer.connection.open.request",
      "peer.connection.accept.request",
      "peer.connection.decline.request",
      "peer.connection.remove.request",
      "peer.connection.list.request",
    ];
    for (const type of types) {
      expect(isPeerInboundMessage(message(type))).toBe(true);
    }
  });

  it("distinguishes peer requests from other inbound messages", () => {
    expect(isPeerInboundMessage(message("peer.presence.get_status.request"))).toBe(true);
    expect(isPeerInboundMessage(message("peer.claim.acquire.request"))).toBe(true);
    expect(isPeerInboundMessage(message("peer.audit.list.request"))).toBe(true);
    expect(isPeerInboundMessage(message("ping"))).toBe(false);
    expect(isPeerInboundMessage(message("get_daemon_config_request"))).toBe(false);
  });
});
