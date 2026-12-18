import { describe, expect, test } from "vitest";
import { connectedItems, filterConnectedItems, type ConnectedSources } from "./connected-model";

const slack = {
  connectionId: "s1",
  installationId: "i1",
  teamId: "T123",
  userId: "U123",
  accountId: "00000000-0000-4000-8000-000000000000",
  endpoint: "https://abcdefghijklmnopqrst.supabase.co/functions/v1/amble-slack",
  provider: "claude",
  chatEnabled: true,
  channels: [{ channelId: "C123", projectId: null }],
  enabled: true,
};

function chat(connectionId: string, state: "online" | "starting" | "failed" | "disabled") {
  return { connectionId, platform: "telegram" as const, state } as NonNullable<
    ConnectedSources["chatApps"]
  >[number];
}

function tool(name: string, secrets: { headerNames?: string[]; envNames?: string[] } = {}) {
  return {
    name,
    transport: "http" as const,
    command: null,
    host: "example.test",
    url: "https://example.test/mcp",
    alwaysLoad: false,
    headerNames: secrets.headerNames ?? [],
    envNames: secrets.envNames ?? [],
  };
}

function keys(sources: ConnectedSources): string[] {
  return connectedItems(sources, (platform) => platform).map((item) => item.key);
}

describe("connectedItems", () => {
  test("lists nothing when the host reports nothing", () => {
    expect(keys({})).toEqual([]);
  });

  test("keeps a locked password manager listed, and says it is locked", () => {
    const entry = { id: "bitwarden" as const, detected: true, enabled: true, unlocked: true };
    expect(keys({ passwordManagers: [entry] })).toEqual(["password-manager-bitwarden"]);
    const detail = (unlocked: boolean) =>
      connectedItems({ passwordManagers: [{ ...entry, unlocked }] }, (platform) => platform).map(
        (item) => item.detail.kind,
      );
    expect(detail(true)).toEqual(["unlocked"]);
    expect(detail(false)).toEqual(["locked"]);
    expect(keys({ passwordManagers: [{ ...entry, detected: false }] })).toEqual([]);
    expect(keys({ passwordManagers: [{ ...entry, enabled: false }] })).toEqual([]);
  });

  test("counts each saved sign-in, enabled Slack connection and online chat app", () => {
    expect(
      keys({
        signIns: [{ origin: "https://example.test", username: "ada" }],
        slack: [slack, { ...slack, connectionId: "s2", enabled: false }],
        chatApps: [
          chat("c1", "online"),
          chat("c2", "starting"),
          chat("c3", "failed"),
          chat("c4", "disabled"),
        ],
      }),
    ).toEqual(["sign-in-https://example.test", "slack-s1", "chat-c1"]);
  });

  test("counts peers only while A2A is on", () => {
    const peers = [{ peerId: "p1", name: "reviewer" }];
    expect(keys({ a2a: { enabled: true, peers } })).toEqual(["peer-p1"]);
    expect(keys({ a2a: { enabled: false, peers } })).toEqual([]);
    expect(keys({ a2a: { enabled: true, peers: [] } })).toEqual([]);
  });

  test("counts a tool that is signed in or holds a key, and never an app's own server", () => {
    const servers = [
      tool("signed-in"),
      tool("with-key", { headerNames: ["Authorization"] }),
      tool("with-env", { envNames: ["API_KEY"] }),
      tool("expired", { headerNames: ["Authorization"] }),
      tool("bare"),
      tool("amble-connector-linear", { headerNames: ["Authorization"] }),
    ];
    const oauth = {
      "signed-in": "connected" as const,
      "with-key": "disconnected" as const,
      expired: "needs-sign-in" as const,
      bare: "disconnected" as const,
      "amble-connector-linear": "connected" as const,
    };
    expect(keys({ tools: { servers, oauth } })).toEqual([
      "tool-signed-in",
      "tool-with-key",
      "tool-with-env",
    ]);
  });

  test("search matches the name or the saved username", () => {
    const items = connectedItems(
      { signIns: [{ origin: "https://example.test", username: "ada" }] },
      (platform) => platform,
    );
    expect(filterConnectedItems(items, "EXAMPLE")).toHaveLength(1);
    expect(filterConnectedItems(items, "ada")).toHaveLength(1);
    expect(filterConnectedItems(items, "slack")).toEqual([]);
  });
});
