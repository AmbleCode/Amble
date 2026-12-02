import { describe, expect, it } from "vitest";
import {
  ServerInfoStatusPayloadSchema,
  SessionInboundMessageSchema,
  WSInboundMessageSchema,
} from "./messages.js";
import {
  encodeWorkspaceShareLink,
  parseWorkspaceShareLink,
  WorkspaceShareGuestFrameSchema,
  WorkspaceShareHostFrameSchema,
  type WorkspaceShareLink,
} from "./workspace-share.js";

const key = "+/".repeat(21) + "a=";
const relay = {
  serverId: "host",
  daemonPublicKeyB64: key,
  relayEndpoint: "relay.example:443",
  relayUseTls: true,
};
const lan = {
  kind: "amble-owner-lan-v1" as const,
  serverId: "host",
  daemonPublicKeyB64: key,
  endpoint: { address: "192.168.1.2", port: 4000 },
};
const link: WorkspaceShareLink = {
  shareId: "share",
  secret: "s".repeat(43),
  expiresAt: 1234,
  relay,
};

describe("link", () => {
  const text = encodeWorkspaceShareLink(link);

  it("round-trips, with the computer's key intact", () => {
    expect(text.startsWith("amble://shared-chat#")).toBe(true);
    const parsed = parseWorkspaceShareLink(` ${text}\n`);
    expect(parsed).toMatchObject({ shareId: "share", secret: link.secret, expiresAt: 1234 });
    expect(parsed.relay).toEqual(relay);
    expect(parsed.lan).toBeUndefined();
  });

  it("round-trips a local network address", () => {
    const parsed = parseWorkspaceShareLink(encodeWorkspaceShareLink({ ...link, lan }));
    expect(parsed.lan?.endpoint).toEqual(lan.endpoint);
  });

  it("names no workspace, chat or permission", () => {
    expect([...new URLSearchParams(text.split("#")[1]).keys()].sort()).toEqual(
      ["exp", "id", "k", "relay", "s", "share", "tls", "v"].sort(),
    );
  });

  it("needs a way to reach the computer", () => {
    expect(() => encodeWorkspaceShareLink({ ...link, relay: undefined })).toThrow(
      "WORKSPACE_SHARE_NO_ROUTE",
    );
  });

  it.each([
    "",
    "amble://shared-chat#",
    "https://example.test/join#offer=x",
    text.replace("v=1", "v=2"),
    text.replace(/&s=[^&]+/, "&s=short"),
    text.replace(/&relay=[^&]+/, ""),
    text.replace(/&share=[^&]+/, ""),
    `${text}&lan=203.0.113.9%3A4000`,
    `${text}&x=${"a".repeat(3000)}`,
  ])("refuses %j", (value) => {
    expect(() => parseWorkspaceShareLink(value)).toThrow("WORKSPACE_SHARE_INVITATION_INVALID");
  });
});

describe("guest frames", () => {
  it.each([
    { type: "amble.workspace-share.prompt", text: "x", model: "m" },
    { type: "amble.workspace-share.prompt", text: "x", agentId: "a" },
    { type: "amble.workspace-share.prompt", text: "" },
    { type: "amble.workspace-share.prompt", text: "x".repeat(20_001) },
    { type: "amble.workspace-share.set_model", model: "m" },
    { type: "amble.workspace-share.ping", extra: 1 },
    { type: "amble.workspace-share.hello", v: 1, shareId: "s", secret: "short" },
  ])("allow nothing else: %j", (frame) => {
    expect(WorkspaceShareGuestFrameSchema.safeParse(frame).success).toBe(false);
  });

  it("carry no field the app did not expect from the computer", () => {
    expect(
      WorkspaceShareHostFrameSchema.parse({
        type: "amble.workspace-share.status",
        status: "idle",
        expiresAt: 1,
        cwd: "/secret",
      }),
    ).not.toHaveProperty("cwd");
  });

  it("keep history rows of kinds this app does not know, for it to skip", () => {
    const items = [{ type: "something_newer", value: 1 }];
    expect(
      WorkspaceShareHostFrameSchema.parse({ type: "amble.workspace-share.snapshot", items }),
    ).toMatchObject({ items });
  });
});

describe("previous releases", () => {
  it("are never admitted by a first frame they would read as a hello", () => {
    const hello = {
      type: "amble.workspace-share.hello",
      v: 1,
      shareId: "share",
      secret: "s".repeat(43),
    };
    expect(WorkspaceShareGuestFrameSchema.safeParse(hello).success).toBe(true);
    // The daemon's WebSocket door, in this and earlier releases, has no such message.
    expect(WSInboundMessageSchema.safeParse(hello).success).toBe(false);
  });

  it("report no support, and unknown features stay readable", () => {
    const info = (features: Record<string, unknown>) =>
      ServerInfoStatusPayloadSchema.parse({
        status: "server_info",
        serverId: "host",
        features,
      });
    expect(info({}).features?.workspaceShare).toBeUndefined();
    expect(() => info({ workspaceShare: true, somethingNewer: true })).not.toThrow();
  });

  it("accepts the Owner requests on this release", () => {
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "workspace.share.create.request",
        agentId: "a",
        requestId: "1",
        acceptedRisk: true,
      }).success,
    ).toBe(true);
  });
});

describe("inspecting a chat", () => {
  const response = {
    type: "workspace.share.inspect.response",
    payload: {
      requestId: "r",
      agentId: "a",
      workspaceLabel: "W",
      title: "T",
      eligible: true,
      code: null,
      reachable: { lan: true, relay: false },
      error: null,
    },
  };

  it("carries the chat's permission mode, which may be unknown or absent", async () => {
    const { WorkspaceShareInspectResponseMessageSchema: schema } =
      await import("./workspace-share.js");
    expect(
      schema.parse({ ...response, payload: { ...response.payload, mode: "Plan" } }).payload.mode,
    ).toBe("Plan");
    expect(() => schema.parse(response)).not.toThrow();
  });
});

describe("permission answers", () => {
  const answer = {
    type: "agent_permission_response",
    agentId: "agent",
    requestId: "request",
    response: { behavior: "allow" },
  };

  it("carry whether a person answered", () => {
    expect(SessionInboundMessageSchema.parse({ ...answer, answeredBy: "person" })).toMatchObject({
      answeredBy: "person",
    });
  });

  it("from previous releases still parse, without the mark", () => {
    expect(SessionInboundMessageSchema.parse(answer)).not.toHaveProperty("answeredBy");
  });
});
