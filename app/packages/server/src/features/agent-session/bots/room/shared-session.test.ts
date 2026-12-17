import { describe, expect, it, vi } from "vitest";
import type { SessionInboundMessage } from "@getpaseo/protocol/messages";
import { BotRoomResultSchema } from "@getpaseo/protocol/bot-room";
import { requiredPermissionForInbound } from "../../../../server/authorization/operation-permissions.js";
import {
  botsSessionFeatureFlags,
  createBotsSessionHandler,
  type BotsSessionServices,
} from "../session/index.js";

const request = {
  type: "bot.room.request",
  requestId: "r1",
  request: { action: "read", projectId: "p" },
} as SessionInboundMessage;

const result = {
  type: "room" as const,
  projectId: "p",
  entries: [],
  nextCursor: null,
  members: [{ botId: "research", name: "Research", role: "member" as const, readable: true }],
  statuses: [{ botId: "research", status: "idle" as const }],
  windowLimited: false,
  membersLimited: false,
  recipientsLimited: false,
};

function handlerFor(owner: boolean, mounted = true) {
  const execute = vi.fn(async () => result);
  const emit = vi.fn();
  const handler = createBotsSessionHandler({
    services: (mounted ? { room: { execute } } : {}) as unknown as BotsSessionServices,
    ownerAllowed: () => owner,
    callerId: () => "device",
    authorizeAgent: async () => true,
    signal: () => new AbortController().signal,
    emit,
  });
  return { execute, handler, emit };
}

// COMPAT(botRoom)
describe("shared room at the session", () => {
  it("serves the Owner a room result", async () => {
    const f = handlerFor(true);
    await f.handler.dispatch(request);
    const sent = f.emit.mock.calls[0]![0];
    expect(sent.type).toBe("bot.room.response");
    expect(sent.payload.error).toBeNull();
    expect(BotRoomResultSchema.parse(sent.payload.result).statuses[0]).toEqual({
      botId: "research",
      status: "idle",
    });
  });

  it("denies a Viewer before the service runs", async () => {
    const f = handlerFor(false);
    await expect(f.handler.dispatch(request)).rejects.toThrow("BOT_ROOM_DENIED");
    expect(f.execute).not.toHaveBeenCalled();
    expect(f.emit).not.toHaveBeenCalled();
  });

  it("denies when the host did not mount the feature", async () => {
    const f = handlerFor(true, false);
    await expect(f.handler.dispatch(request)).rejects.toThrow("BOT_ROOM_DENIED");
  });

  it("reports a host code and never message text", async () => {
    const f = handlerFor(true);
    f.execute.mockRejectedValue(new Error("BOT_ROOM_LIMIT"));
    await f.handler.dispatch(request);
    expect(f.emit.mock.calls[0]![0].payload).toEqual({
      requestId: "r1",
      result: null,
      error: "BOT_ROOM_LIMIT",
    });
  });

  it("is advertised only to an Owner session that has the service", () => {
    const flag = (owner: boolean, mounted: boolean) =>
      botsSessionFeatureFlags({
        allowsBotPages: () => owner,
        allowsBotCapability: (feature) => owner && (feature !== "room" || mounted),
      }).botRoom;
    expect(flag(true, true)).toBe(true);
    expect(flag(true, false)).toBe(false);
    expect(flag(false, true)).toBe(false);
  });

  it("needs the daemon.manage permission both ways", () => {
    expect(requiredPermissionForInbound(request)).toBe("daemon.manage");
  });
});
