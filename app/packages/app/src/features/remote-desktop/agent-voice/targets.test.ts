import { describe, expect, it } from "vitest";
import type { Agent } from "@/stores/session-store";
import { agentOfTab, listVoiceTargets, resolveVoiceTarget } from "./targets";

function agent(id: string, at: number, extra: Partial<Agent> = {}): Agent {
  return {
    id,
    title: ` ${id} `,
    lastActivityAt: new Date(at),
    parentAgentId: null,
    ...extra,
  } as Agent;
}

function sessions(hosts: Record<string, Agent[]>) {
  return Object.fromEntries(
    Object.entries(hosts).map(([serverId, agents]) => [
      serverId,
      { agents: new Map(agents.map((entry) => [entry.id, entry])) },
    ]),
  );
}

describe("remote desktop voice targets", () => {
  it("lists chats from every computer, newest first, without archived or helper agents", () => {
    const state = sessions({
      a: [agent("old", 1), agent("gone", 9, { archivedAt: new Date(2) })],
      b: [
        agent("new", 5),
        agent("child", 8, { parentAgentId: "new" }),
        agent("hidden", 7, { background: true }),
      ],
    });
    expect(listVoiceTargets(state).map((target) => [target.serverId, target.title])).toEqual([
      ["b", "new"],
      ["a", "old"],
    ]);
  });

  it("reads the chat of a tab and ignores other tabs", () => {
    const tabs = [
      { tabId: "1", target: { kind: "agent", agentId: "x" } },
      { tabId: "2", target: { kind: "draft" } },
    ];
    expect(agentOfTab("a", tabs, "1")).toEqual({ serverId: "a", agentId: "x" });
    expect(agentOfTab("a", tabs, "2")).toBeNull();
  });

  it("takes the first candidate that still exists and never guesses", () => {
    const state = sessions({
      a: [agent("picked", 1, { archivedAt: new Date(2) }), agent("opened", 1), agent("other", 9)],
    });
    const picked = { serverId: "a", agentId: "picked" };
    const opened = { serverId: "a", agentId: "opened" };
    expect(resolveVoiceTarget(state, [picked, opened])?.agentId).toBe("opened");
    expect(resolveVoiceTarget(state, [null, { serverId: "b", agentId: "opened" }])).toBeNull();
  });
});
