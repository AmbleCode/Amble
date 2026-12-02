import { describe, expect, it } from "vitest";
import { createHostAppBadgeCounter, hostAppBadgeSources } from "./app-badge.js";
import { pushBadges } from "./push-badges.js";

type Sources = Parameters<typeof hostAppBadgeSources>[0];
type Live = ReturnType<Sources["agentManager"]["listAgents"]>[number];
type Stored = Awaited<ReturnType<Sources["agentStorage"]["listActive"]>>[number];

const parent = (agentId: string, serverId = "here") => ({
  "paseo.parent-agent-id": agentId,
  "paseo.parent-server-id": serverId,
});

function live(id: string, changes: Partial<Live> = {}): Live {
  return {
    id,
    provider: "claude",
    workspaceId: "ws",
    labels: {},
    lifecycle: "idle",
    pendingPermissions: new Map(),
    attention: { requiresAttention: false },
    ...changes,
  };
}

function stored(id: string, changes: Partial<Stored> = {}): Stored {
  return {
    id,
    provider: "claude",
    workspaceId: "ws",
    labels: {},
    lastStatus: "closed",
    ...changes,
  };
}

const unseen = { requiresAttention: true, attentionReason: "finished" } as const;
const asking = new Map([["p", {}]]);

function counter(agents: { live?: Live[]; stored?: Stored[] }) {
  return createHostAppBadgeCounter(
    hostAppBadgeSources({
      serverId: "here",
      agentManager: { listAgents: () => agents.live ?? [] },
      agentStorage: { listActive: async () => agents.stored ?? [] },
      workspaces: {
        listActive: async () => [
          { workspaceId: "ws", projectId: "project" },
          { workspaceId: "ws-of-archived-project", projectId: "old" },
        ],
      },
      projects: {
        list: async () => [
          { projectId: "project" },
          { projectId: "old", archivedAt: "2026-01-01T00:00:00Z" },
        ],
      },
      providers: { listRegisteredProviderIds: () => ["claude"] },
    }),
  );
}

describe("host app badge count", () => {
  it("counts top-level chats once, whichever of their agents is waiting", async () => {
    const count = await counter({
      live: [
        live("asks", { pendingPermissions: asking }),
        live("parent"),
        live("child", { labels: parent("parent"), pendingPermissions: asking }),
        live("grandchild", { labels: parent("child"), attention: unseen }),
        live("replying", { lifecycle: "running" }),
      ],
      stored: [
        stored("unseen", unseen),
        stored("failed", {
          lastStatus: "error",
          requiresAttention: true,
          attentionReason: "error",
        }),
        stored("seen"),
        // The live reading wins over the saved record of the same agent.
        stored("replying", unseen),
      ],
    })();
    expect(count("unread")).toBe(4);
    expect(count("needs_you")).toBe(3);
    expect(count("off")).toBe(0);
  });

  it("leaves out what the phone's directory does not show", async () => {
    const count = await counter({
      live: [live("internal", { internal: true, attention: unseen })],
      stored: [
        stored("archived", { ...unseen, archivedAt: "2026-01-01T00:00:00Z" }),
        stored("old-project", { ...unseen, workspaceId: "ws-of-archived-project" }),
        stored("no-workspace", { ...unseen, workspaceId: undefined }),
        stored("gone-provider", { ...unseen, provider: "removed" }),
        stored("lost-child", { ...unseen, labels: parent("not-here") }),
      ],
    })();
    expect(count("unread")).toBe(0);
  });

  it("treats a child of another computer's agent as top-level here", async () => {
    const count = await counter({
      stored: [stored("delegated", { ...unseen, labels: parent("elsewhere", "other") })],
    })();
    expect(count("unread")).toBe(1);
  });
});

describe("push badges", () => {
  const counted = async () => (mode: string) => (mode === "unread" ? 2 : 1);

  it("adds each phone's other computers and skips phones that want no number", async () => {
    const badges = await pushBadges(
      [
        { token: "unread", appBadge: { mode: "unread", otherComputers: 3 } },
        { token: "needs", appBadge: { mode: "needs_you", otherComputers: 0 } },
        { token: "off", appBadge: { mode: "off", otherComputers: 3 } },
        { token: "older-app" },
      ],
      counted,
      () => {
        throw new Error("unexpected");
      },
    );
    expect([...badges!]).toEqual([
      ["unread", 5],
      ["needs", 1],
    ]);
  });

  it("sends no number rather than a wrong one when counting fails", async () => {
    let reported = 0;
    const badges = await pushBadges(
      [{ token: "phone", appBadge: { mode: "unread", otherComputers: 3 } }],
      async () => {
        throw new Error("storage unavailable");
      },
      () => {
        reported += 1;
      },
    );
    expect(badges).toBeUndefined();
    expect(reported).toBe(1);
  });
});
