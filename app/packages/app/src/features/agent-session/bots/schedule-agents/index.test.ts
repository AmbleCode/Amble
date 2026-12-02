import { describe, expect, it } from "vitest";
import { emptyDotsData, type DotsData } from "../model";
import { botsScheduleAgentKeys, withoutBotsSchedules } from "./index";

describe("songScheduleAgentKeys", () => {
  it("names each saved Bots conversation by computer and agent", () => {
    const data = {
      ...emptyDotsData(),
      chats: [
        { serverId: "host-a", agentId: "agent-1" },
        { serverId: "host-b", agentId: "agent-2" },
        { serverId: "host-a", agentId: "" },
        { agentId: "agent-3" },
      ],
    } as unknown as DotsData;
    expect([...botsScheduleAgentKeys(data)].sort()).toEqual(["host-a:agent-1", "host-b:agent-2"]);
  });

  it("is empty when no conversation is saved", () => {
    expect(botsScheduleAgentKeys(emptyDotsData()).size).toBe(0);
  });

  it("hides only schedules aimed at a Bot conversation", () => {
    const music = { id: "a", serverId: "host-a", target: { type: "agent", agentId: "agent-1" } };
    const otherHost = {
      id: "b",
      serverId: "host-b",
      target: { type: "agent", agentId: "agent-1" },
    };
    const plain = { id: "c", serverId: "host-a", target: { type: "agent", agentId: "agent-9" } };
    const fresh = { id: "d", serverId: "host-a", target: { type: "new-agent" } };
    const keys = new Set(["host-a:agent-1"]);
    expect(withoutBotsSchedules([music, otherHost, plain, fresh], keys).map((s) => s.id)).toEqual([
      "b",
      "c",
      "d",
    ]);
    expect(withoutBotsSchedules([music], new Set()).length).toBe(1);
  });
});
