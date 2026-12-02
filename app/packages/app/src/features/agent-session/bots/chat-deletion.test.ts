import { describe, expect, test, vi } from "vitest";
import { deleteBotsChat, type BotsChatDeletePorts } from "./chat-deletion";
import type { DotChat } from "./model";

function chat(patch: Partial<DotChat> = {}): DotChat {
  return {
    draftId: "draft",
    dotId: "dot",
    pageId: null,
    title: "Saved chat",
    createdAt: 1,
    serverId: "host",
    workspaceId: "work",
    agentId: "agent",
    ...patch,
  };
}

function ports(overrides: Partial<BotsChatDeletePorts> = {}): BotsChatDeletePorts {
  return {
    confirm: vi.fn(async () => true),
    client: vi.fn(() => ({ cancelAgent: vi.fn(async () => undefined) })),
    online: vi.fn(() => true),
    remove: vi.fn(() => true),
    close: vi.fn(),
    say: vi.fn(),
    ...overrides,
  };
}

describe("deleteSongChat", () => {
  test("cancels running work before removing the link", async () => {
    const p = ports();
    await expect(deleteBotsChat(chat(), p)).resolves.toBe(true);
    expect(p.client).toHaveBeenCalledWith("host");
    expect(p.remove).toHaveBeenCalledWith("draft");
    expect(p.close).toHaveBeenCalledWith("dot", "draft");
    expect(p.say).toHaveBeenCalledWith(
      "Chat deleted from Bots. The Amble conversation remains in History.",
    );
  });

  test("declining the confirmation changes nothing", async () => {
    const p = ports({ confirm: vi.fn(async () => false) });
    await expect(deleteBotsChat(chat(), p)).resolves.toBe(false);
    expect(p.client).not.toHaveBeenCalled();
    expect(p.remove).not.toHaveBeenCalled();
  });

  test("an offline computer keeps the link because work cannot be stopped", async () => {
    const p = ports({ online: vi.fn(() => false) });
    await expect(deleteBotsChat(chat(), p)).resolves.toBe(false);
    expect(p.remove).not.toHaveBeenCalled();
    expect(p.say).toHaveBeenCalledWith(
      "That computer is offline, so this chat's work could not be stopped. The link was kept.",
    );
  });

  test("a failed stop keeps the link for retry", async () => {
    const cancelAgent = vi.fn(async () => {
      throw new Error("offline");
    });
    const p = ports({ client: vi.fn(() => ({ cancelAgent })) });
    await expect(deleteBotsChat(chat(), p)).resolves.toBe(false);
    expect(p.remove).not.toHaveBeenCalled();
    expect(p.say).toHaveBeenCalledWith(
      "Could not stop this chat's work. The link was kept; reconnect and retry.",
    );
  });

  test("a host without stop support keeps the link", async () => {
    const p = ports({ client: vi.fn(() => null) });
    await expect(deleteBotsChat(chat(), p)).resolves.toBe(false);
    expect(p.remove).not.toHaveBeenCalled();
  });

  test("a draft chat is removed without a stop request", async () => {
    const p = ports();
    await expect(deleteBotsChat(chat({ agentId: null, serverId: null }), p)).resolves.toBe(true);
    expect(p.client).not.toHaveBeenCalled();
    expect(p.remove).toHaveBeenCalledWith("draft");
  });

  test("a failed local save keeps the open chat state", async () => {
    const p = ports({ remove: vi.fn(() => false) });
    await expect(deleteBotsChat(chat({ agentId: null }), p)).resolves.toBe(false);
    expect(p.close).not.toHaveBeenCalled();
  });
});
