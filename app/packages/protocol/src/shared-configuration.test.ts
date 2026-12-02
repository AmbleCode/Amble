import { expect, test } from "vitest";
import {
  ServerInfoStatusPayloadSchema,
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
} from "./messages.js";

test("shared configuration capability is optional and ordinary old-client profile edits remain accepted", () => {
  const previous = { status: "server_info", serverId: "host", features: {} };
  expect(
    ServerInfoStatusPayloadSchema.parse(previous).features?.sharedAgentProfilesCas,
  ).toBeUndefined();
  expect(
    ServerInfoStatusPayloadSchema.parse({ ...previous, features: { sharedAgentProfilesCas: true } })
      .features?.sharedAgentProfilesCas,
  ).toBe(true);
  const oldEdit = {
    type: "set_daemon_config_request",
    requestId: "old-client",
    config: { agentProfiles: [{ id: "a", name: "Profile", provider: "codex" }] },
  };
  expect(SessionInboundMessageSchema.parse(oldEdit)).toEqual(oldEdit);
});

test("existing config envelopes preserve CAS marker and owner revision for host validation", () => {
  const revision = "a".repeat(64);
  const request = {
    type: "set_daemon_config_request",
    requestId: "review",
    config: { sharedAgentProfilesImport: { version: 1, expectedRevision: revision, profiles: [] } },
  };
  expect(SessionInboundMessageSchema.parse(request)).toEqual(request);
  const response = {
    type: "set_daemon_config_response",
    payload: {
      requestId: "review",
      config: {
        mcp: { injectIntoAgents: false },
        agentProfiles: [],
        sharedAgentProfiles: { version: 1, revision },
      },
    },
  };
  expect(SessionOutboundMessageSchema.parse(response)).toMatchObject(response);
});
