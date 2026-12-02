import { describe, expect, it } from "vitest";
import { SessionAuthorization } from "../../../server/authorization/index.js";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import { connectionFixture } from "./test-fixtures.js";
import { dispatchServiceConnectionMessage } from "./session.js";
import { canManageServiceConnections } from "./authority.js";

describe("Connections RPC authority and dispatch", () => {
  const fixture = connectionFixture();
  const requests: SessionInboundMessage[] = [
    { type: "connections.list.request", requestId: "r" },
    { type: "connections.oauth.start.request", requestId: "r", providerId: "gmail" },
    { type: "connections.oauth.status.request", requestId: "r", attemptId: "unknown" },
    { type: "connections.oauth.disconnect.request", requestId: "r", providerId: "gmail" },
    {
      type: "connections.oauth.client.save.request",
      requestId: "r",
      providerId: "gmail",
      clientId: "test-client",
    },
    {
      type: "connections.oauth.token.save.request",
      requestId: "r",
      providerId: "gmail",
      accessToken: "test-token",
    },
  ];
  it("requires original remote owner provenance and rechecks revocation rather than trusting saved session permissions", () => {
    const owner = {
      active: true,
      hostManagement: true,
      developer: false,
      viewer: false,
      remote: false,
    };
    expect(canManageServiceConnections(owner)).toBe(true);
    expect(canManageServiceConnections({ ...owner, developer: true })).toBe(false);
    expect(canManageServiceConnections({ ...owner, viewer: true })).toBe(false);
    expect(canManageServiceConnections({ ...owner, active: false })).toBe(false);
    expect(canManageServiceConnections({ ...owner, hostManagement: false })).toBe(false);
    expect(canManageServiceConnections({ ...owner, remote: true })).toBe(false);
    const remote = { ...owner, remote: true, principalId: "paired-device" };
    expect(canManageServiceConnections(remote)).toBe(false);
    expect(
      canManageServiceConnections({
        ...remote,
        revalidatePrincipal: () => ({ permissions: ["daemon.manage"] }),
      }),
    ).toBe(true);
    expect(
      canManageServiceConnections({ ...remote, revalidatePrincipal: () => ({ permissions: [] }) }),
    ).toBe(false);
    expect(
      canManageServiceConnections({
        ...remote,
        revalidatePrincipal: () => ({ permissions: ["daemon.manage"], developer: {} }),
      }),
    ).toBe(false);
    expect(
      canManageServiceConnections({
        ...remote,
        revalidatePrincipal: () => {
          throw new Error("unavailable");
        },
      }),
    ).toBe(false);
  });
  it("requires daemon.manage for requests and responses, denying developer, empty and viewer grants", async () => {
    const service = fixture.service({
      paseoHome: fixture.home(),
      clients: {},
      isAuthorized: () => true,
    });
    const responses: SessionOutboundMessage[] = [];
    for (const request of requests)
      await dispatchServiceConnectionMessage(service, request, (response) =>
        responses.push(response),
      );
    expect(responses.map((response) => response.type)).toEqual(
      requests.map((request) => request.type.replace("request", "response")),
    );
    for (const message of requests) {
      expect(new SessionAuthorization(["daemon.manage"]).allowsInbound(message)).toBe(true);
      for (const denied of [
        new SessionAuthorization([]),
        new SessionAuthorization(["workspace.read", "workspace.write"]),
      ])
        expect(denied.allowsInbound(message)).toBe(false);
    }
    for (const message of responses) {
      expect(new SessionAuthorization(["daemon.manage"]).allowsOutbound(message)).toBe(true);
      for (const denied of [
        new SessionAuthorization([]),
        new SessionAuthorization(["workspace.read", "workspace.write"]),
      ])
        expect(denied.allowsOutbound(message)).toBe(false);
    }
  });
});
