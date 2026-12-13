import { describe, expect, it } from "vitest";
import type { Dot, DotChat } from "../model";
import { botPlaces } from "./bot-panel-model";

const dot: Dot = { id: "writer", name: "Writer", instructions: "", spaceId: null };

function chat(patch: Partial<DotChat>): DotChat {
  return {
    draftId: "chat",
    dotId: "writer",
    pageId: null,
    title: "Chat",
    createdAt: 1,
    serverId: "host",
    workspaceId: "workspace",
    agentId: "agent",
    ...patch,
  };
}

describe("the places a Bot's settings lead to", () => {
  it("offers none that need a chat or memory to a Bot with neither", () => {
    expect(botPlaces({ dot, chats: [chat({ serverId: null, agentId: null })] })).toEqual({
      routines: false,
      activity: false,
      memory: false,
      skills: false,
    });
  });

  it("offers routines and activity once a chat runs on a computer", () => {
    expect(botPlaces({ dot, chats: [chat({})] })).toMatchObject({
      routines: true,
      activity: true,
    });
    expect(botPlaces({ dot, chats: [chat({ dotId: "scout" })] })).toMatchObject({
      routines: false,
      activity: false,
    });
  });

  it("offers Memory to a Bot that remembers or learns, and Skills only to one that learns", () => {
    const policy = { research: false, connectedApps: false, memory: false, learning: false };
    expect(
      botPlaces({ dot: { ...dot, policy: { ...policy, memory: true } }, chats: [] }),
    ).toMatchObject({ memory: true, skills: false });
    expect(
      botPlaces({ dot: { ...dot, policy: { ...policy, learning: true } }, chats: [] }),
    ).toMatchObject({ memory: true, skills: true });
  });
});
