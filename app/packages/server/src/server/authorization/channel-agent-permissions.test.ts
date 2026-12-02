import { expect, it } from "vitest";
import type { SessionInboundMessage, SessionOutboundMessage } from "../messages.js";
import { SessionAuthorization } from "./index.js";

it("channel bot management and metadata require daemon management in both directions", () => {
  const owner = new SessionAuthorization(["daemon.manage"]);
  const restricted = [
    [],
    ["daemon.read"],
    ["workspace.read", "workspace.write", "workspace.manage"],
    ["hub.execute"],
  ] as const;
  for (const operation of [
    "connections.list",
    "connections.configure",
    "connections.remove",
    "pairing.list",
    "pairing.approve",
    "pairing.clear",
    "topics.list",
    "topics.ensure",
    "topics.rename",
  ]) {
    const request = {
      type: `channel.agent.${operation}.request`,
    } as SessionInboundMessage;
    const response = {
      type: `channel.agent.${operation}.response`,
    } as SessionOutboundMessage;
    expect(owner.allowsInbound(request)).toBe(true);
    expect(owner.allowsOutbound(response)).toBe(true);
    for (const permissions of restricted) {
      const principal = new SessionAuthorization([...permissions]);
      expect(principal.allowsInbound(request)).toBe(false);
      expect(principal.allowsOutbound(response)).toBe(false);
    }
    const viewer = new SessionAuthorization(["desktop.use"], true);
    expect(viewer.allowsInbound(request)).toBe(false);
    expect(viewer.allowsOutbound(response)).toBe(false);
  }
});
