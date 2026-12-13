// A notification's link to a Bot's conversation: the chat opens in the Bot's place once, with its
// computer beside it when the link asks; a chat this device does not hold says so.
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { emptyDotsData, type DotChat, type DotsData } from "../model";
import { useLinkedChat, type LinkedChat } from "./linked-chat";

const chat: DotChat = {
  draftId: "chat-1",
  dotId: "writer",
  pageId: null,
  title: "Saved",
  createdAt: 1,
  serverId: "host",
  workspaceId: "workspace",
  agentId: "agent",
};
const held: DotsData = { ...emptyDotsData(), chats: [chat] };
const calls = { openChat: vi.fn(), showBotPanel: vi.fn(), say: vi.fn() };
let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  for (const call of Object.values(calls)) call.mockClear();
});

function Link({ data, link }: { data: DotsData; link: LinkedChat }) {
  const dataRef = React.useRef(data);
  useLinkedChat({ botId: "writer", link, dataRef, ...calls });
  return null;
}

async function mount(data: DotsData, link: LinkedChat) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<Link data={data} link={link} />));
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return (next: LinkedChat) => act(async () => root.render(<Link data={data} link={next} />));
}

describe("a notification link in the new layout", () => {
  it("opens the Bot's conversation and its computer, once", async () => {
    const again = await mount(held, { draftId: "chat-1", panel: "computer" });
    expect(calls.openChat).toHaveBeenCalledWith(chat);
    expect(calls.showBotPanel).toHaveBeenCalledWith("writer", "computer");
    await again({ draftId: "chat-1", panel: "computer" });
    expect(calls.openChat).toHaveBeenCalledTimes(1);
  });

  it("opens only the conversation when the link does not ask for the computer", async () => {
    await mount(held, { draftId: "chat-1" });
    expect(calls.openChat).toHaveBeenCalledWith(chat);
    expect(calls.showBotPanel).not.toHaveBeenCalled();
  });

  it("says so, and opens nothing, for a conversation this device does not hold", async () => {
    await mount(held, { draftId: "gone", panel: "computer" });
    expect(calls.say).toHaveBeenCalledWith("This conversation is not on this device.");
    expect(calls.openChat).not.toHaveBeenCalled();
    expect(calls.showBotPanel).not.toHaveBeenCalled();
  });

  it("does not open a chat that has no linked agent on a computer", async () => {
    await mount({ ...held, chats: [{ ...chat, agentId: null }] }, { draftId: "chat-1" });
    expect(calls.say).toHaveBeenCalledTimes(1);
    expect(calls.openChat).not.toHaveBeenCalled();
  });
});
