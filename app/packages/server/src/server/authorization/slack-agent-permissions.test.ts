import { expect, it } from "vitest";
import type { SessionInboundMessage, SessionOutboundMessage } from "../messages.js";
import { SessionAuthorization } from "./index.js";

it("Slack configuration and metadata require host management on incoming and outgoing data", () => {
  const owner = new SessionAuthorization(["daemon.manage"]);
  const restricted = [
    new SessionAuthorization([]),
    new SessionAuthorization(["daemon.read"]),
    new SessionAuthorization(["workspace.read", "workspace.write", "workspace.manage"]),
    new SessionAuthorization(["hub.execute"]),
    new SessionAuthorization(["desktop.use"], true),
  ];
  for (const operation of ["list", "configure", "remove"]) {
    const request = {
      type: `slack.agent.connections.${operation}.request`,
    } as SessionInboundMessage;
    const response = {
      type: `slack.agent.connections.${operation}.response`,
    } as SessionOutboundMessage;
    expect(owner.allowsInbound(request)).toBe(true);
    expect(owner.allowsOutbound(response)).toBe(true);
    for (const principal of restricted) {
      expect(principal.allowsInbound(request)).toBe(false);
      expect(principal.allowsOutbound(response)).toBe(false);
    }
  }
});
