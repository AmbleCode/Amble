import { describe, expect, it } from "vitest";
import { emptyDotsData, type Dot, type DotChat, type DotsData } from "../model";
import { resolveChatRoute } from "./chat-route";

const dot = (id: string): Dot => ({ id, name: id, instructions: "", spaceId: null });
const chat = (
  draftId: string,
  dotId: string,
  agentId: string | null,
  createdAt: number,
): DotChat => ({
  draftId,
  dotId,
  pageId: null,
  title: draftId,
  createdAt,
  serverId: "host",
  workspaceId: "workspace",
  agentId,
});
const project = { id: "p1", name: "Launch", spaceId: null, dotIds: ["writer"] };

function data(patch: Partial<DotsData>): DotsData {
  return { ...emptyDotsData(), ...patch };
}

describe("where a row of the Chats list goes", () => {
  it("opens a Bot's chat by its link's id or its agent's id, and nothing it does not hold", () => {
    const held = data({ dots: [dot("writer")], chats: [chat("c1", "writer", "agent-1", 1)] });
    for (const channelId of ["c1", "agent-1"]) {
      expect(resolveChatRoute({ kind: "open-conversation", channelId }, held, 64)).toMatchObject({
        kind: "show",
        botId: "writer",
        makeCoordinatorFor: null,
        chat: { draftId: "c1" },
      });
    }
    expect(resolveChatRoute({ kind: "open-conversation", channelId: "x" }, held, 64)).toEqual({
      kind: "missing",
    });
    // A chat of a Bot this device no longer holds has nowhere to open.
    const gone = data({ dots: [], chats: [chat("c1", "writer", "agent-1", 1)] });
    expect(resolveChatRoute({ kind: "open-conversation", channelId: "c1" }, gone, 64)).toEqual({
      kind: "missing",
    });
  });

  it("opens a Bot from its Activity with its saved chat, or without one", () => {
    const held = data({ dots: [dot("writer")], chats: [chat("c1", "writer", "agent-1", 1)] });
    expect(
      resolveChatRoute({ kind: "open-chat", botId: "writer", channelId: "agent-1" }, held, 64),
    ).toMatchObject({ kind: "show", botId: "writer", chat: { draftId: "c1" } });
    expect(
      resolveChatRoute({ kind: "open-chat", botId: "writer", channelId: "other" }, held, 64),
    ).toMatchObject({ kind: "show", botId: "writer", chat: null });
    expect(
      resolveChatRoute({ kind: "open-chat", botId: "nobody", channelId: "agent-1" }, held, 64),
    ).toEqual({ kind: "missing" });
  });

  it("opens a team chat as its Coordinator's last or newest chat, making the Coordinator only when missing", () => {
    const made = data({
      dots: [dot("writer"), dot("coordinator-p1")],
      projects: [project],
      chats: [chat("old", "coordinator-p1", "a-old", 1), chat("new", "coordinator-p1", "a-new", 9)],
    });
    expect(resolveChatRoute({ kind: "open-room", projectId: "p1" }, made, 64)).toMatchObject({
      kind: "show",
      botId: "coordinator-p1",
      chat: { draftId: "new" },
      makeCoordinatorFor: null,
    });
    // The chat the person was last in wins over the newest.
    const left = { ...made, lastChatByDot: { "coordinator-p1": "old" } };
    expect(resolveChatRoute({ kind: "open-room", projectId: "p1" }, left, 64)).toMatchObject({
      chat: { draftId: "old" },
    });
    const notYet = data({ dots: [dot("writer")], projects: [project] });
    expect(resolveChatRoute({ kind: "open-room", projectId: "p1" }, notYet, 64)).toEqual({
      kind: "show",
      botId: "coordinator-p1",
      chat: null,
      makeCoordinatorFor: "p1",
    });
    // The device's Bot limit stops a new Coordinator, never an existing one.
    expect(resolveChatRoute({ kind: "open-room", projectId: "p1" }, notYet, 1)).toEqual({
      kind: "limit",
    });
    expect(resolveChatRoute({ kind: "open-room", projectId: "p1" }, made, 1)).toMatchObject({
      kind: "show",
    });
    expect(resolveChatRoute({ kind: "open-room", projectId: "nope" }, made, 64)).toEqual({
      kind: "missing",
    });
  });
});
