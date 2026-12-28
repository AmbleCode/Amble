import { describe, expect, it, vi } from "vitest";
import { createBotsSessionHandler } from "../session/index.js";

const message = {
  type: "bot.computer.request" as const,
  requestId: "request-1",
  request: { action: "erase" as const, serverId: "host", dotId: "a" },
};

function setup(owner: boolean) {
  const execute = vi.fn(async () => ({
    type: "bot_computer_erased" as const,
    serverId: "host",
    dotId: "a",
    removed: 2,
    remaining: 0,
  }));
  const emit = vi.fn();
  const handler = createBotsSessionHandler({
    services: { computerErase: { execute } },
    ownerAllowed: () => owner,
    callerId: () => "caller",
    authorizeAgent: async () => true,
    signal: () => new AbortController().signal,
    emit,
  });
  return { handler, execute, emit };
}

describe("the erase request on a session", () => {
  it("reaches the erase service for the owner", async () => {
    const { handler, execute, emit } = setup(true);
    await handler.dispatch(message);
    expect(execute).toHaveBeenCalledOnce();
    expect(emit).toHaveBeenCalledWith({
      type: "bot.computer.response",
      payload: {
        requestId: "request-1",
        result: expect.objectContaining({ removed: 2 }),
        error: null,
      },
    });
  });

  it("is refused for anyone else", async () => {
    const { handler, execute } = setup(false);
    await expect(handler.dispatch(message)).rejects.toThrow("BOT_COMPUTER_DENIED");
    expect(execute).not.toHaveBeenCalled();
  });
});
