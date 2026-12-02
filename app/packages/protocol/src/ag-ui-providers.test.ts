import { describe, expect, it } from "vitest";
import {
  AgUiProvidersRequestSchema,
  AgUiProvidersResultSchema,
  AgUiProvidersSessionRequestSchema,
  AgUiProvidersSessionResponseSchema,
} from "./ag-ui-providers.js";
import {
  ServerInfoStatusPayloadSchema,
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
} from "./messages.js";

describe("AG-UI provider management messages (ADR-0183)", () => {
  it("accepts each action and refuses unknown fields and bad ids", () => {
    for (const request of [
      { action: "list" },
      { action: "save", id: "ag-ui-a", label: "A", url: "https://agents.example.com/run" },
      { action: "save", id: "ag-ui-a", label: "A", confirmPrivateNetwork: false },
      { action: "set_key", id: "ag-ui-a", key: "k" },
      { action: "clear_key", id: "ag-ui-a" },
      { action: "remove", id: "ag-ui-a" },
      { action: "test", id: "ag-ui-a" },
    ])
      expect(AgUiProvidersRequestSchema.safeParse(request).success, request.action).toBe(true);
    for (const request of [
      { action: "list", extra: 1 },
      { action: "remove", id: "openai" },
      { action: "set_key", id: "ag-ui-a" },
      { action: "set_key", id: "ag-ui-a", key: "" },
      { action: "get_key", id: "ag-ui-a" },
    ])
      expect(AgUiProvidersRequestSchema.safeParse(request).success).toBe(false);
  });

  it("has no field a response could use to return a key or a full address", () => {
    const view = {
      id: "ag-ui-a",
      label: "A",
      host: "agents.example.com:443",
      hasCredential: true,
      disclosureConfirmed: true,
      privateNetworkConfirmed: false,
      availability: "untested",
      code: null,
    };
    const parsed = AgUiProvidersResultSchema.parse({
      type: "providers",
      providers: [{ ...view, key: "sk-secret", url: "https://agents.example.com/run?token=x" }],
    });
    expect(JSON.stringify(parsed)).not.toMatch(/sk-secret|token=x|\/run/);
    expect(Object.keys(parsed.providers[0]!).sort()).toEqual(Object.keys(view).sort());
  });

  it("rides the session unions as an optional pair, and the server_info flag is optional", () => {
    const request = {
      type: "agui.providers.manage.request",
      requestId: "r",
      request: { action: "list" },
    };
    expect(AgUiProvidersSessionRequestSchema.safeParse(request).success).toBe(true);
    expect(SessionInboundMessageSchema.safeParse(request).success).toBe(true);
    const response = {
      type: "agui.providers.manage.response",
      payload: { requestId: "r", result: { type: "providers", providers: [] }, error: null },
    };
    expect(AgUiProvidersSessionResponseSchema.safeParse(response).success).toBe(true);
    expect(SessionOutboundMessageSchema.safeParse(response).success).toBe(true);
    expect(
      SessionOutboundMessageSchema.safeParse({
        ...response,
        payload: { requestId: "r", result: null, error: "AGUI_CONFIG_DENIED" },
      }).success,
    ).toBe(true);
  });

  it("an earlier host that sends no flag still parses, and the flag is read only when true", () => {
    const old = ServerInfoStatusPayloadSchema.parse({
      status: "server_info",
      serverId: "earlier-host",
      features: { songTracking: true },
    });
    expect(old.features?.agUiProviders).toBeUndefined();
    const capable = ServerInfoStatusPayloadSchema.parse({
      status: "server_info",
      serverId: "host",
      features: { agUiProviders: true },
    });
    expect(capable.features?.agUiProviders).toBe(true);
  });

  it("changes no earlier message: the song.tracking request still parses as before", () => {
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "song.tracking.request",
        requestId: "r",
        request: { action: "list" },
      }).success,
    ).toBe(true);
  });
});
