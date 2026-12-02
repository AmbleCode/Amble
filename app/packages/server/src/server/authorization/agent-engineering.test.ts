import { expect, test } from "vitest";
import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import { OWNER_PERMISSIONS, SessionAuthorization } from "./index.js";

test.each(["workspace.engineering", "host.configuration.preflight", "project.skill_effectiveness"])(
  "%s retains management permission in both directions and revokes immediately",
  (operation) => {
    const request = { type: `${operation}.request` } as SessionInboundMessage;
    const response = { type: `${operation}.response` } as SessionOutboundMessage;
    for (const permissions of [
      [],
      ["workspace.read"],
      ["workspace.read", "workspace.write"],
    ] as const) {
      const denied = new SessionAuthorization(permissions);
      expect(denied.allowsInbound(request)).toBe(false);
      expect(denied.allowsOutbound(response)).toBe(false);
    }
    const owner = new SessionAuthorization(OWNER_PERMISSIONS);
    expect(owner.allowsInbound(request)).toBe(true);
    expect(owner.allowsOutbound(response)).toBe(true);
    owner.replacePermissions(["workspace.read", "workspace.write"]);
    expect(owner.allowsInbound(request)).toBe(false);
    expect(owner.allowsOutbound(response)).toBe(false);
  },
);
