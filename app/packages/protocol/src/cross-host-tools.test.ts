import { describe, expect, it } from "vitest";
import {
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
  ServerInfoStatusPayloadSchema,
} from "./messages.js";

describe("cross-host initiating access contract", () => {
  it("accepts the bounded source read and refuses a client-selected plan", () => {
    const request = { type: "cross.host.tools.access.request", requestId: "access" };
    expect(SessionInboundMessageSchema.safeParse(request).success).toBe(true);
    expect(SessionInboundMessageSchema.safeParse({ ...request, tier: "premium" }).success).toBe(
      false,
    );
    expect(
      SessionInboundMessageSchema.safeParse({ ...request, requestId: "x".repeat(129) }).success,
    ).toBe(false);
  });

  it("retains old server-info parsing and adds capability-gated admission", () => {
    const status = { status: "server_info", serverId: "source" };
    expect(ServerInfoStatusPayloadSchema.parse(status).features).toBeUndefined();
    expect(
      ServerInfoStatusPayloadSchema.parse({ ...status, features: { crossHostToolAccess: true } })
        .features?.crossHostToolAccess,
    ).toBe(true);
    expect(
      SessionOutboundMessageSchema.safeParse({
        type: "cross.host.tools.access.response",
        payload: { requestId: "access", allowed: false, code: "CROSS_HOST_PAID_REQUIRED" },
      }).success,
    ).toBe(true);
  });
});
