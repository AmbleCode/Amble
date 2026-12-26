import { expect, test } from "vitest";
import { SessionOutboundMessageSchema } from "./messages.js";

// The host tags every subscribed event with its subscription id. A schema that drops the id
// leaves the client unable to route the event to the observer that asked for it.
test.each(["mcp.apps.invalidated", "tool.diagnostics.invalidated"] as const)(
  "%s keeps the subscription id the host added",
  (type) => {
    const parsed = SessionOutboundMessageSchema.parse({
      type,
      payload: { reason: "scope-changed", subscriptionId: "events-1" },
    });
    expect(parsed).toEqual({
      type,
      payload: { reason: "scope-changed", subscriptionId: "events-1" },
    });
  },
);

test.each(["mcp.apps.invalidated", "tool.diagnostics.invalidated"] as const)(
  "%s still parses without a subscription id",
  (type) => {
    expect(
      SessionOutboundMessageSchema.parse({ type, payload: { reason: "scope-changed" } }),
    ).toEqual({ type, payload: { reason: "scope-changed" } });
  },
);
