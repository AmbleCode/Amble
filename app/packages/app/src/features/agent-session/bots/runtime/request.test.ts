import { expect, test, vi } from "vitest";
import type { BotRuntimeRequest, BotRuntimeResult } from "@getpaseo/protocol/bot-runtime";
import { createBotsRuntimeModel } from "./model";
import { createBotsRuntimeRequest } from "./request";

const chat = (agentId: string, dotId: string, title: string) =>
  ({ agentId, dotId, title, serverId: "host", workspaceId: "workspace" }) as never;

/** The computer refuses the archived conversation, as the real one does. */
function fixture({ denyEverything = false, paused: startPaused = false } = {}) {
  let paused = startPaused;
  let revision = 0;
  const send = vi.fn(async (_hostId: string, request: BotRuntimeRequest) => {
    if (denyEverything && request.action !== "status") throw new Error("BOT_RUNTIME_DENIED");
    if (request.action === "enroll_agent" && request.agentId === "archived")
      throw new Error("BOT_RUNTIME_DENIED");
    if (request.action === "set_paused") {
      paused = request.paused;
      revision++;
    }
    return {
      paused,
      revision,
      updatedAt: 1,
      durability: "confirmed",
      cleanup: [],
    } satisfies BotRuntimeResult;
  });
  let id = 0;
  const model = createBotsRuntimeModel({
    request: createBotsRuntimeRequest(
      () => ({
        dots: [{ id: "bot", name: "Sora" }] as never,
        chats: [chat("archived", "removed", "Old chat"), chat("live", "bot", "Hello")],
      }),
      send,
    ),
    storage: { load: () => null, save: () => {} },
    newId: () => `change-${++id}`,
  });
  model.setHosts([{ hostId: "host", name: "Main PC", online: true, supported: true }]);
  return { model, send };
}

test.each([true, false])(
  "a refused conversation is named and does not stop set_paused %s",
  async (paused) => {
    const { model, send } = fixture({ paused: !paused });
    await model.setPaused(paused);
    expect(send).toHaveBeenCalledWith("host", {
      action: "enroll_agent",
      agentId: "live",
      dotId: "bot",
    });
    expect(model.getSnapshot().hosts[0]).toMatchObject({
      status: "confirmed",
      result: { paused, skipped: ["Old chat"] },
    });
  },
);

test("a caller the computer refuses still cannot pause", async () => {
  const { model } = fixture({ denyEverything: true });
  await expect(model.setPaused(true)).rejects.toThrow("BOT_RUNTIME_DENIED");
  expect(model.getSnapshot().hosts[0]).toMatchObject({ status: "failed" });
});
