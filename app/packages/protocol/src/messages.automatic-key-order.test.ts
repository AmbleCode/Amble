import { expect, test } from "vitest";
import {
  AgentProviderContinueRequestMessageSchema,
  ServerInfoStatusPayloadSchema,
  SessionInboundMessageSchema,
  WSOutboundMessageSchema,
} from "./messages.js";
import { validateWSOutboundMessage } from "./validation/ws-outbound.js";

test.each([undefined, false, true])(
  "provider continuation support is optional for older peers (%s)",
  (supported) => {
    const parsed = ServerInfoStatusPayloadSchema.parse({
      status: "server_info",
      serverId: "host",
      features: supported === undefined ? {} : { providerContinuation: supported },
    });
    expect(parsed.features?.providerContinuation).toBe(supported);
  },
);

test("the continue request keeps the model optional and is part of the inbound union", () => {
  const base = {
    type: "agent.provider.continue.request",
    agentId: "agent",
    provider: "claude",
    requestId: "request",
  };
  expect(AgentProviderContinueRequestMessageSchema.safeParse(base).success).toBe(true);
  expect(SessionInboundMessageSchema.safeParse({ ...base, model: "opus" }).success).toBe(true);
  expect(SessionInboundMessageSchema.safeParse({ ...base, provider: undefined }).success).toBe(
    false,
  );
});

test.each([
  { requestId: "r", agentId: "a", accepted: true, error: null },
  { requestId: "r", agentId: "a", accepted: true, error: null, provider: "claude" },
  {
    requestId: "r",
    agentId: "a",
    accepted: false,
    error: "AGENT_PROVIDER_CONTINUATION_BUSY: Wait for the current reply.",
    code: "AGENT_PROVIDER_CONTINUATION_BUSY",
  },
])("the continue response validates with or without its optional fields", (payload) => {
  const message = { type: "agent.provider.continue.response", payload };
  expect(WSOutboundMessageSchema.safeParse({ type: "session", message }).success).toBe(true);
  expect(validateWSOutboundMessage({ type: "session", message }).success).toBe(true);
});

test.each([undefined, false, true])(
  "key priority support is optional for older peers (%s)",
  (supported) => {
    const parsed = ServerInfoStatusPayloadSchema.parse({
      status: "server_info",
      serverId: "host",
      features: {
        providerKeys: true,
        ...(supported === undefined ? {} : { providerKeyOrder: supported }),
        ...(supported === undefined ? {} : { providerKeySelection: supported }),
        ...(supported === undefined ? {} : { providerConnectionSwitching: supported }),
      },
    });
    expect(parsed.features?.providerKeys).toBe(true);
    expect(parsed.features?.providerKeyOrder).toBe(supported);
    expect(parsed.features?.providerKeySelection).toBe(supported);
    expect(parsed.features?.providerConnectionSwitching).toBe(supported);
  },
);
