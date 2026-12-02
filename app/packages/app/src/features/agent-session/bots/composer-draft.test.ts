import { expect, test } from "vitest";
import { removeChatLinks, retainedComposerDraftId } from "./composer-draft";
import { emptyDotsData, type DotChat } from "./model";

function chat(draftId: string, agentId: string | null): DotChat {
  return {
    draftId,
    dotId: "bot",
    pageId: null,
    title: "",
    createdAt: 1,
    serverId: agentId ? "host" : null,
    workspaceId: agentId ? "workspace" : null,
    agentId,
  };
}

test("a draft that already has a conversation is not continued", () => {
  const dot = { composerDraftId: "draft" };
  expect(retainedComposerDraftId(dot, [chat("draft", "agent")])).toBeUndefined();
});

test("an unsent, failed or unknown send keeps its draft", () => {
  const dot = { composerDraftId: "draft" };
  expect(retainedComposerDraftId(dot, [])).toBe("draft");
  expect(retainedComposerDraftId(dot, [chat("draft", null)])).toBe("draft");
  expect(retainedComposerDraftId(dot, [chat("other", "agent")])).toBe("draft");
  expect(retainedComposerDraftId({}, [])).toBeUndefined();
});

test("removing a chat link also releases its draft, and leaves other drafts", () => {
  const bot = { id: "bot", name: "Bot", instructions: "", spaceId: null };
  const data = {
    ...emptyDotsData(),
    dots: [
      { ...bot, composerDraftId: "sent" },
      { ...bot, id: "other", composerDraftId: "unsent" },
    ],
    chats: [chat("sent", "agent"), chat("kept", "agent-2")],
  };
  const next = removeChatLinks(data, (entry) => entry.draftId === "sent");
  expect(next.chats.map((entry) => entry.draftId)).toEqual(["kept"]);
  expect(next.dots[0]).not.toHaveProperty("composerDraftId");
  expect(next.dots[1]).toBe(data.dots[1]);
  expect(removeChatLinks(data, () => false)).toBe(data);
});
