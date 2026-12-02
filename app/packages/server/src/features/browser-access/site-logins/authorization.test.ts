import { describe, expect, it } from "vitest";
import { SessionAuthorization } from "../../../server/authorization/index.js";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";

describe("saved site sign-in RPCs", () => {
  const requests: SessionInboundMessage[] = [
    { type: "site_logins.list.request", requestId: "r" },
    { type: "site_logins.forget.request", requestId: "r", origin: "https://crm.acme.com" },
  ];
  const responses: SessionOutboundMessage[] = [
    {
      type: "site_logins.list.response",
      payload: {
        requestId: "r",
        logins: [{ origin: "https://crm.acme.com", username: "a", savedAt: "x" }],
      },
    },
    { type: "site_logins.forget.response", payload: { requestId: "r", logins: [] } },
  ];

  it("requires daemon.manage in both directions and denies viewer and empty grants", () => {
    const owner = new SessionAuthorization(["daemon.manage"]);
    const denied = [
      new SessionAuthorization([]),
      new SessionAuthorization(["workspace.read", "workspace.write"]),
    ];
    for (const message of requests) {
      expect(owner.allowsInbound(message)).toBe(true);
      for (const session of denied) expect(session.allowsInbound(message)).toBe(false);
    }
    for (const message of responses) {
      expect(owner.allowsOutbound(message)).toBe(true);
      for (const session of denied) expect(session.allowsOutbound(message)).toBe(false);
    }
  });
});
