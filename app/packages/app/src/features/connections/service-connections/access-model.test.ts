import { describe, expect, it } from "vitest";
import type { ServiceConnectionSummary } from "@getpaseo/protocol/messages";
import { channelStarters, connectedGrants, slackStarters } from "./access-model";

const connection = (patch: Partial<ServiceConnectionSummary>) =>
  ({
    providerId: "github",
    displayName: "GitHub",
    status: "connected",
    ...patch,
  }) as ServiceConnectionSummary;

describe("what agents may do with a connected app", () => {
  it("lists only apps that are connected or need the Owner", () => {
    expect(
      connectedGrants(
        [
          connection({}),
          connection({ providerId: "linear", displayName: "Linear", status: "not_connected" }),
          connection({ providerId: "gmail", displayName: "Gmail", status: "needs_reauth" }),
          connection({ providerId: "drive", displayName: "Drive", contentReadable: false }),
          connection({ providerId: "jira", displayName: "Jira", authKind: "token" }),
        ],
        [],
      ).map(({ id, account }) => [id, account]),
    ).toEqual([
      ["github", "canRead"],
      ["gmail", "signInAgain"],
      ["drive", "signedInOnly"],
      ["jira", "token"],
    ]);
  });
});

describe("chat apps that can start an agent", () => {
  it("counts the Slack agent's project channels and says whether direct chat is on", () => {
    const [starter] = slackStarters([
      {
        connectionId: "s1",
        enabled: true,
        chatEnabled: false,
        channels: [
          { channelId: "C01", projectId: "p" },
          { channelId: "C02", projectId: null },
        ],
      } as never,
    ]);
    expect(starter).toMatchObject({
      on: true,
      who: { kind: "ownAccount" },
      reach: { kind: "slack", chat: false, projects: 1 },
    });
  });

  it("tells a tool-free chat, a project and a Bot conversation apart", () => {
    const base = { platform: "telegram", enabled: false, allowedUserIds: ["1", "2"] };
    const starters = channelStarters(
      [
        { ...base, connectionId: "a", mode: "chat", dmPolicy: "pairing" },
        { ...base, connectionId: "b", mode: "project" },
        { ...base, connectionId: "c", mode: "chat", bot: { agentId: "x", dotId: "y" } },
      ] as never,
      () => "Telegram",
    );
    expect(starters.map((starter) => starter.reach.kind)).toEqual(["toolFree", "project", "bot"]);
    expect(starters[0]).toMatchObject({
      platform: "Telegram",
      on: false,
      who: { kind: "approved", count: 2, pairing: true },
    });
  });
});
