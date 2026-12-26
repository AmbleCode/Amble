import { describe, expect, test } from "vitest";
import { z } from "zod";
import {
  IntegrationConnectionStatusSchema,
  IntegrationsConnectionListRequestMessageSchema,
  IntegrationsConnectionSaveRequestMessageSchema,
  ServerInfoStatusPayloadSchema,
  ServiceConnectionSummarySchema,
  SessionInboundMessageSchema,
  WSOutboundMessageSchema,
} from "./messages.js";
import { validateWSOutboundMessage } from "./validation/ws-outbound.js";

describe("additional integration negotiation", () => {
  test("an older host's list parser strips the new opt-in", () => {
    const legacy = z.object({
      type: z.literal("integrations.connection.list.request"),
      requestId: z.string(),
    });
    const request = {
      type: "integrations.connection.list.request",
      requestId: "r",
      includeAdditionalProviders: true,
    };
    expect(legacy.parse(request)).toEqual({ type: request.type, requestId: "r" });
    expect(
      IntegrationsConnectionListRequestMessageSchema.parse(legacy.parse(request))
        .includeAdditionalProviders,
    ).toBeUndefined();
  });
  test("beta.77 hosts strip the accepted list and current hosts tolerate future IDs", () => {
    const beta77 = z.object({
      type: z.literal("integrations.connection.list.request"),
      requestId: z.string(),
      includeAdditionalProviders: z.boolean().optional(),
    });
    const request = {
      type: "integrations.connection.list.request",
      requestId: "r",
      includeAdditionalProviders: true,
      acceptedProviders: ["github", "notion", "future"],
    };
    expect(beta77.parse(request)).not.toHaveProperty("acceptedProviders");
    expect(IntegrationsConnectionListRequestMessageSchema.parse(request).acceptedProviders).toEqual(
      request.acceptedProviders,
    );
    expect(
      IntegrationsConnectionListRequestMessageSchema.safeParse({
        ...request,
        acceptedProviders: Array(33).fill("future"),
      }).success,
    ).toBe(false);
  });
  test.each([
    "discord",
    "linear",
    "github",
    "notion",
    "gitlab",
    "jira",
    "asana",
    "trello",
    "airtable",
    "sentry",
    "figma",
  ])("accepts the new %s provider in explicitly requested responses and saves", (provider) => {
    expect(IntegrationConnectionStatusSchema.parse({ provider, connected: false })).toEqual({
      provider,
      connected: false,
    });
    expect(
      IntegrationsConnectionSaveRequestMessageSchema.safeParse({
        type: "integrations.connection.save.request",
        requestId: "r",
        provider,
        token: "fake",
      }).success,
    ).toBe(true);
  });

  test("a previous-release provider enum rejects expanded values", () => {
    const legacy = z.enum(["slack", "microsoft-teams", "discord", "linear", "github", "notion"]);
    for (const provider of ["gitlab", "jira", "asana", "trello", "airtable", "sentry", "figma"]) {
      expect(legacy.safeParse(provider).success).toBe(false);
    }
  });
});

const serviceConnection = {
  providerId: "future-provider",
  displayName: "Future service",
  category: "email",
  authKind: "oauth",
  status: "not_connected",
};

describe("service connections", () => {
  test("older peers strip the optional capability and current peers accept its absence", () => {
    const legacy = z.object({
      status: z.literal("server_info"),
      serverId: z.string(),
      features: z.object({ integrationsConnections: z.boolean().optional() }).optional(),
    });
    const current = {
      status: "server_info",
      serverId: "host",
      features: { integrationsConnections: true, serviceConnections: true },
    };
    const old = legacy.parse(current);
    expect(old.features).toEqual({ integrationsConnections: true });
    expect(ServerInfoStatusPayloadSchema.parse(old).features?.serviceConnections).toBeUndefined();
    expect(ServerInfoStatusPayloadSchema.parse(current).features?.serviceConnections).toBe(true);
  });

  test("summary identity stays open to unknown providers and optional metadata can be omitted", () => {
    expect(ServiceConnectionSummarySchema.parse(serviceConnection)).toEqual(serviceConnection);
    const withMetadata = {
      ...serviceConnection,
      status: "connected",
      accountLabel: "person@example.test",
      connectedAt: "2026-10-31T12:00:00.000Z",
    };
    expect(ServiceConnectionSummarySchema.parse(withMetadata)).toEqual(withMetadata);
    expect(
      ServiceConnectionSummarySchema.parse({
        ...serviceConnection,
        status: "unavailable",
        unavailableReason: "oauth_not_configured",
      }).unavailableReason,
    ).toBe("oauth_not_configured");
  });

  test("content readability is optional so older hosts still parse", () => {
    expect(ServiceConnectionSummarySchema.parse(serviceConnection).contentReadable).toBeUndefined();
    for (const contentReadable of [true, false])
      expect(
        ServiceConnectionSummarySchema.parse({ ...serviceConnection, contentReadable })
          .contentReadable,
      ).toBe(contentReadable);
  });

  test.each([
    { contentReadable: "yes" },
    { providerId: "" },
    { providerId: "p".repeat(65) },
    { displayName: "n".repeat(81) },
    { accountLabel: "a".repeat(257) },
    { connectedAt: "d".repeat(41) },
    { category: "unknown" },
    { authKind: "password" },
    { status: "ready" },
    { unavailableReason: "unknown" },
  ])("rejects malformed summary fields: %j", (fields) => {
    expect(
      ServiceConnectionSummarySchema.safeParse({ ...serviceConnection, ...fields }).success,
    ).toBe(false);
  });

  test.each([
    { type: "connections.list.request" },
    { type: "connections.oauth.start.request", providerId: "future-provider" },
    { type: "connections.oauth.status.request", attemptId: "attempt" },
    { type: "connections.oauth.disconnect.request", providerId: "future-provider" },
  ])("registers $type in the inbound union", (message) => {
    const request = { ...message, requestId: "r" };
    expect(SessionInboundMessageSchema.parse(request)).toEqual(request);
    expect(SessionInboundMessageSchema.safeParse(message).success).toBe(false);
  });

  test.each([
    { type: "connections.list.response", connections: [serviceConnection] },
    {
      type: "connections.oauth.start.response",
      result: {
        status: "started",
        attemptId: "attempt",
        authorizationUrl: "https://provider.example.test/authorize",
        expiresAt: "2026-10-31T12:10:00.000Z",
      },
    },
    ...["oauth_not_configured", "unknown_provider", "unsupported", "already_pending"].map(
      (code) => ({
        type: "connections.oauth.start.response",
        result: { status: "error", code, message: "Cannot connect this service." },
      }),
    ),
    ...["pending", "connected", "denied", "expired", "failed"].map((attemptStatus) => ({
      type: "connections.oauth.status.response",
      attemptStatus,
    })),
    {
      type: "connections.oauth.status.response",
      attemptStatus: "connected",
      connection: { ...serviceConnection, status: "connected" },
    },
    { type: "connections.oauth.disconnect.response", connection: serviceConnection },
  ])("validates response through source and generated wire schemas: %j", ({ type, ...payload }) => {
    const frame = { type: "session", message: { type, payload: { requestId: "r", ...payload } } };
    expect(WSOutboundMessageSchema.parse(frame)).toEqual(frame);
    expect(validateWSOutboundMessage(frame)).toEqual({ success: true, data: frame, skipped: [] });
  });

  test.each([
    { type: "connections.list.response", connections: [{ ...serviceConnection, providerId: "" }] },
    { type: "connections.oauth.start.response", result: { status: "started", attemptId: "a" } },
    {
      type: "connections.oauth.start.response",
      result: { status: "error", code: "unknown", message: "Unavailable" },
    },
    { type: "connections.oauth.status.response", attemptStatus: "unknown" },
    { type: "connections.oauth.disconnect.response" },
  ])("source and generated validators reject malformed responses: %j", ({ type, ...payload }) => {
    const frame = { type: "session", message: { type, payload: { requestId: "r", ...payload } } };
    expect(WSOutboundMessageSchema.safeParse(frame).success).toBe(false);
    expect(validateWSOutboundMessage(frame).success).toBe(false);
  });
});

describe("connection agent tools", () => {
  const listed = (payload: object) => ({
    type: "session",
    message: {
      type: "connections.list.response",
      payload: { requestId: "r", connections: [], ...payload },
    },
  });

  test("keeps the tools a host lists and accepts a host that lists none", () => {
    const agentTools = { gmail: [{ name: "get_mail", source: "account" }] };
    for (const message of [listed({ agentTools }), listed({})]) {
      expect(WSOutboundMessageSchema.parse(message)).toEqual(message);
      expect(validateWSOutboundMessage(message).success).toBe(true);
    }
  });
});
