import { describe, expect, test, vi } from "vitest";
import { archiveBotsChat, type BotsChatArchivePorts } from "./chat-archive";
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

function ports(overrides: Partial<BotsChatArchivePorts> = {}): BotsChatArchivePorts {
  return {
    confirm: vi.fn(async () => true),
    client: vi.fn(() => ({ archiveAgent: vi.fn(async () => ({ archivedAt: "now" })) })),
    online: vi.fn(() => true),
    markArchived: vi.fn(() => true),
    close: vi.fn(),
    say: vi.fn(),
    ...overrides,
  };
}

describe("archiveSongChat", () => {
  test("archives the host agent, marks the local chat archived, and closes the open one", async () => {
    const p = ports();
    await expect(archiveBotsChat(chat(), p)).resolves.toBe(true);
    expect(p.client).toHaveBeenCalledWith("host");
    expect(p.markArchived).toHaveBeenCalledWith("draft");
    expect(p.close).toHaveBeenCalledWith("dot", "draft");
    expect(p.say).toHaveBeenCalledWith("Chat archived. The Amble conversation remains in History.");
  });

  test("declining the confirmation changes nothing", async () => {
    const p = ports({ confirm: vi.fn(async () => false) });
    await expect(archiveBotsChat(chat(), p)).resolves.toBe(false);
    expect(p.markArchived).not.toHaveBeenCalled();
  });

  test("an offline computer keeps the chat visible", async () => {
    const p = ports({ online: vi.fn(() => false) });
    await expect(archiveBotsChat(chat(), p)).resolves.toBe(false);
    expect(p.markArchived).not.toHaveBeenCalled();
    expect(p.say).toHaveBeenCalledWith("That computer is offline, so this chat was not archived.");
  });

  test("a host without archive support keeps the chat visible", async () => {
    const p = ports({ client: vi.fn(() => null) });
    await expect(archiveBotsChat(chat(), p)).resolves.toBe(false);
    expect(p.markArchived).not.toHaveBeenCalled();
  });

  test("a failed host archive keeps the local chat visible", async () => {
    const archiveAgent = vi.fn(async () => {
      throw new Error("offline");
    });
    const p = ports({ client: vi.fn(() => ({ archiveAgent })) });
    await expect(archiveBotsChat(chat(), p)).resolves.toBe(false);
    expect(p.markArchived).not.toHaveBeenCalled();
  });

  test("a chat with no host agent cannot be archived", async () => {
    const p = ports();
    await expect(archiveBotsChat(chat({ agentId: null }), p)).resolves.toBe(false);
    expect(p.client).not.toHaveBeenCalled();
  });

  test("a failed local save still reports the host archive truthfully", async () => {
    const p = ports({ markArchived: vi.fn(() => false) });
    await expect(archiveBotsChat(chat(), p)).resolves.toBe(true);
    expect(p.say).toHaveBeenCalledWith(
      "Chat archived on the computer, but Bots could not save the local change.",
    );
  });
});
