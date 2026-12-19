import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  latestAssistantReply,
  markPetAskAnswered,
  petAskSnippet,
  resolvePetAskChat,
  sendPetQuestion,
  usePetAskStore,
} from "./pet-ask";
import type { StreamItem } from "@/types/stream";
import type { DotsData } from "../../model";

const chat = (id: string, dotId: string, extra: Record<string, unknown> = {}) => ({
  draftId: id,
  dotId,
  pageId: null,
  title: id,
  createdAt: 1,
  serverId: `server-${id}`,
  workspaceId: "ws",
  agentId: `agent-${id}`,
  ...extra,
});

function data(chats: ReturnType<typeof chat>[]): Pick<DotsData, "chats"> {
  return { chats } as Pick<DotsData, "chats">;
}

beforeEach(() => {
  usePetAskStore.setState({ byBot: {} });
});

describe("pet ask target", () => {
  it("picks the Bot's newest non-archived conversation on a computer", () => {
    const d = data([
      chat("old", "pip"),
      chat("new", "pip", { createdAt: 2 }),
      chat("archived", "pip", { createdAt: 3, archivedAt: 100 }),
      chat("other", "nova", { createdAt: 4 }),
      chat("local", "pip", { createdAt: 5, serverId: null, agentId: null }),
    ]);
    expect(resolvePetAskChat(d, "pip")).toEqual({
      serverId: "server-new",
      agentId: "agent-new",
      draftId: "new",
    });
    expect(resolvePetAskChat(d, "missing")).toBeNull();
  });

  it("reads the newest assistant reply and shortens long text for the bubble", () => {
    const items = [
      { kind: "assistant_message", id: "a1", text: "first", timestamp: new Date() },
      { kind: "user_message", id: "u2", text: "question", timestamp: new Date() },
      { kind: "assistant_message", id: "a2", text: "  second\nreply  ", timestamp: new Date() },
    ] as unknown as StreamItem[];
    expect(latestAssistantReply(items, [])).toEqual({ id: "a2", text: "second\nreply" });
    expect(petAskSnippet("one\n two\tthree")).toBe("one two three");
    const long = petAskSnippet("x".repeat(300));
    expect(long.length).toBeLessThanOrEqual(180);
    expect(long.endsWith("…")).toBe(true);
  });
});

describe("sending a pet question", () => {
  it("queues the question into the Bot's existing conversation and waits for a reply", async () => {
    const send = vi.fn(async () => undefined);
    const ok = await sendPetQuestion(
      { botId: "pip", text: "  what is the status?  " },
      {
        data: data([chat("c1", "pip")]),
        client: { connected: true, send },
        latestReply: () => ({ id: "old-reply", text: "earlier answer" }),
        messageId: () => "msg-1",
        now: () => 1000,
      },
    );
    expect(ok).toBe(true);
    expect(send).toHaveBeenCalledWith("agent-c1", "what is the status?", {
      messageId: "msg-1",
      activeTurnBehavior: "queue",
    });
    expect(usePetAskStore.getState().byBot.pip).toMatchObject({
      status: "waiting",
      serverId: "server-c1",
      agentId: "agent-c1",
      baselineId: "old-reply",
      baselineText: "earlier answer",
    });
  });

  it("shows a failure when the Bot has no conversation or its computer is disconnected", async () => {
    const send = vi.fn(async () => undefined);
    expect(
      await sendPetQuestion(
        { botId: "pip", text: "hello" },
        { data: data([]), client: { connected: true, send } },
      ),
    ).toBe(false);
    expect(usePetAskStore.getState().byBot.pip?.status).toBe("failed");
    expect(send).not.toHaveBeenCalled();
    expect(
      await sendPetQuestion(
        { botId: "pip", text: "hello" },
        { data: data([chat("c1", "pip")]), client: { connected: false, send } },
      ),
    ).toBe(false);
    expect(usePetAskStore.getState().byBot.pip?.status).toBe("failed");
    expect(send).not.toHaveBeenCalled();
  });

  it("turns the next assistant reply into the pet's bubble line", async () => {
    await sendPetQuestion(
      { botId: "pip", text: "status?" },
      {
        data: data([chat("c1", "pip")]),
        client: { connected: true, send: vi.fn(async () => undefined) },
        latestReply: () => ({ id: "old-reply", text: "earlier answer" }),
        now: () => 1000,
      },
    );
    expect(usePetAskStore.getState().byBot.pip?.status).toBe("waiting");
    markPetAskAnswered("pip", "  All green today.  ");
    expect(usePetAskStore.getState().byBot.pip).toMatchObject({
      status: "answered",
      text: "All green today.",
    });
    markPetAskAnswered("pip", "a later message does not replace it");
    expect(usePetAskStore.getState().byBot.pip?.text).toBe("All green today.");
  });
});
