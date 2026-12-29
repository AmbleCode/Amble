import { describe, expect, it, vi } from "vitest";
import type { BotAgentBinding } from "@getpaseo/protocol/bot-pages";
import { emptyDotsData, type Dot, type DotChat, type DotsData } from "../model";
import { createBotsSpaceAccess } from "./space-access";

const target = {
  serverId: "pc",
  workspaceId: "workspace",
  agentId: "agent",
  draftId: "draft",
  dotId: "bot",
};

function world(bot: Partial<Dot> = {}) {
  let data: DotsData = {
    ...emptyDotsData(),
    dots: [{ id: "bot", name: "Writer", instructions: "", spaceId: null, ...bot } as Dot],
    chats: [
      { draftId: "draft", dotId: "bot", serverId: "pc", agentId: "agent" } as unknown as DotChat,
    ],
    spaces: [
      { id: "here", name: "Projects", hostBinding: { serverId: "pc", spaceId: "here" } },
      { id: "away", name: "Laptop", hostBinding: { serverId: "laptop", spaceId: "away" } },
    ] as DotsData["spaces"],
  };
  const bindings: BotAgentBinding[] = [];
  const actions = {
    setSpaceAccess: vi.fn(async (_bot: Dot, spaceId: string) => {
      data = { ...data, dots: data.dots.map((d) => ({ ...d, authorizedSpaceIds: [spaceId] })) };
    }),
    grantChatPages: vi.fn(async (_chat: DotChat, _bot: Dot, _mode: "read" | "write") => {}),
  };
  const access = createBotsSpaceAccess({
    getData: () => data,
    request: async () => ({ type: "bindings", bindings }),
    actions,
  });
  const bind = (spaceIds: string[], mode: "read" | "write" = "write") =>
    bindings.splice(0, bindings.length, {
      agentId: "agent",
      dotId: "bot",
      spaceIds,
      defaultSpaceId: null,
      mode,
      revision: 1,
    });
  return { access, actions, bind };
}

describe("giving a Bot conversation Space access", () => {
  it("says what is missing and offers only Spaces on that computer", async () => {
    expect(await world().access.inspect(target)).toEqual({
      kind: "bot",
      hasSpace: false,
      spaces: [{ id: "here", name: "Projects" }],
    });
    expect(await world({ authorizedSpaceIds: ["away"] }).access.inspect(target)).toMatchObject({
      kind: "bot",
      hasSpace: true,
    });
    expect(await world({ authorizedSpaceIds: ["here"] }).access.inspect(target)).toEqual({
      kind: "conversation",
      spaces: [{ id: "here", name: "Projects" }],
    });
    const held = world();
    held.bind(["here"]);
    expect(await held.access.inspect(target)).toEqual({ kind: "granted" });
  });

  it("keeps a conversation's read-only mode", async () => {
    const { access, actions, bind } = world({ authorizedSpaceIds: ["here"] });
    bind([], "read");
    await access.grant(target, null);
    expect(actions.setSpaceAccess).not.toHaveBeenCalled();
    expect(actions.grantChatPages.mock.calls[0]?.[2]).toBe("read");
  });

  it("accepts a grant the computer made first, and reports any other failure", async () => {
    const raced = world();
    raced.actions.grantChatPages.mockImplementation(async () => {
      raced.bind(["here"]);
      throw new Error("BOT_PAGES_CONFLICT");
    });
    await expect(raced.access.grant(target, "here")).resolves.toBeUndefined();
    const refused = world();
    refused.actions.grantChatPages.mockRejectedValue(new Error("BOT_PAGES_DENIED"));
    await expect(refused.access.grant(target, "here")).rejects.toThrow("BOT_PAGES_DENIED");
  });

  it("changes nothing for a conversation that is not this Bot's", async () => {
    const { access, actions } = world();
    await expect(access.grant({ ...target, agentId: "other" }, "here")).rejects.toThrow(
      "DOTS_CHAT_UNRESOLVED",
    );
    expect(actions.setSpaceAccess).not.toHaveBeenCalled();
  });
});
