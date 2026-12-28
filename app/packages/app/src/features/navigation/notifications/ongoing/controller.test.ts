import { describe, expect, it, vi } from "vitest";
import { createOngoingChatsController } from "./controller";
import type { RunningChatTarget } from "./model";

function chat(agentId: string, title: string | null = "Task"): RunningChatTarget {
  return { serverId: "srv-1", agentId, title, focused: false, updatedAtMs: 1 };
}

describe("createOngoingChatsController", () => {
  it("creates the channel once, avoids duplicate posts, and dismisses when idle", async () => {
    let chats: RunningChatTarget[] = [];
    const ensureChannel = vi.fn(async () => {});
    const show = vi.fn(async () => {});
    const dismiss = vi.fn(async () => {});
    const onError = vi.fn();

    const controller = createOngoingChatsController({
      readChats: () => chats,
      ensureChannel,
      show,
      dismiss,
      onError,
    });

    await controller.flush();
    expect(ensureChannel).not.toHaveBeenCalled();
    expect(show).not.toHaveBeenCalled();
    // Clears anything an earlier run of the app left behind.
    expect(dismiss).toHaveBeenCalledTimes(1);
    dismiss.mockClear();

    chats = [chat("a-1", "Build app")];
    await controller.flush();
    expect(ensureChannel).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenLastCalledWith(
      expect.objectContaining({
        title: "Chat running",
        body: "Build app",
        data: { serverId: "srv-1", agentId: "a-1", reason: "ongoing" },
      }),
    );

    // Same content does not repost.
    await controller.flush();
    expect(show).toHaveBeenCalledTimes(1);

    // Second running chat updates in place without recreating the channel.
    chats = [chat("a-1", "Build app"), chat("a-2", "Run checks")];
    await controller.flush();
    expect(ensureChannel).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledTimes(2);
    expect(show).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: "2 chats running", count: 2 }),
    );

    // Going idle dismisses once.
    chats = [];
    await controller.flush();
    expect(dismiss).toHaveBeenCalledTimes(1);
    await controller.flush();
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
  });

  it("dismisses a shown notification when disposed", async () => {
    const dismiss = vi.fn(async () => {});
    const controller = createOngoingChatsController({
      readChats: () => [chat("a-1")],
      ensureChannel: async () => {},
      show: async () => {},
      dismiss,
      onError: () => {},
    });

    await controller.flush();
    controller.dispose();
    expect(dismiss).toHaveBeenCalledTimes(1);
  });
});
