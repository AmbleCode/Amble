import { describe, expect, it, vi } from "vitest";
import type { SessionInboundMessage } from "@getpaseo/protocol/messages";
import { requiredPermissionForInbound } from "../../../../server/authorization/operation-permissions.js";
import {
  botsSessionFeatureFlags,
  createBotsSessionHandler,
  type BotsSessionServices,
} from "../session/index.js";

const request = {
  type: "bot.handoff-recovery.request",
  requestId: "r1",
  request: { action: "list" },
} as SessionInboundMessage;

function handlerFor(owner: boolean, mounted = true) {
  const execute = vi.fn(async () => ({
    type: "handoffs" as const,
    items: [],
    outcome: null,
    handoffId: null,
  }));
  const emit = vi.fn();
  const handler = createBotsSessionHandler({
    services: (mounted ? { handoffRecovery: { execute } } : {}) as unknown as BotsSessionServices,
    ownerAllowed: () => owner,
    callerId: () => "device",
    authorizeAgent: async () => true,
    signal: () => new AbortController().signal,
    emit,
  });
  return { execute, handler, emit };
}

describe("handoff recovery at the session", () => {
  it("serves the Owner the handoff list", async () => {
    const f = handlerFor(true);
    await f.handler.dispatch(request);
    expect(f.execute).toHaveBeenCalledWith(
      { ownerAllowed: expect.any(Function) },
      { action: "list" },
    );
    const sent = f.emit.mock.calls[0]![0];
    expect(sent.type).toBe("bot.handoff-recovery.response");
    expect(sent.payload.error).toBeNull();
    expect(sent.payload.result).toEqual({
      type: "handoffs",
      items: [],
      outcome: null,
      handoffId: null,
    });
  });

  it("denies a Viewer before the service runs", async () => {
    const f = handlerFor(false);
    await expect(f.handler.dispatch(request)).rejects.toThrow("BOT_HANDOFF_RECOVERY_DENIED");
    expect(f.execute).not.toHaveBeenCalled();
    expect(f.emit).not.toHaveBeenCalled();
  });

  it("denies when the host did not mount the feature", async () => {
    const f = handlerFor(true, false);
    await expect(f.handler.dispatch(request)).rejects.toThrow("BOT_HANDOFF_RECOVERY_DENIED");
  });

  it("reports a host code and never task text", async () => {
    const f = handlerFor(true);
    f.execute.mockRejectedValueOnce(new Error("BOT_HANDOFF_RECOVERY_STALE"));
    await f.handler.dispatch(request);
    const sent = f.emit.mock.calls[0]![0];
    expect(sent.payload).toEqual({
      requestId: "r1",
      result: null,
      error: "BOT_HANDOFF_RECOVERY_STALE",
    });
  });

  it("is advertised only to an Owner session that has the service", () => {
    const flag = (owner: boolean, mounted: boolean) =>
      botsSessionFeatureFlags({
        allowsBotPages: () => owner,
        allowsBotCapability: (feature) => owner && (feature !== "handoffRecovery" || mounted),
      }).botHandoffRecovery;
    expect(flag(true, true)).toBe(true);
    expect(flag(true, false)).toBe(false);
    expect(flag(false, true)).toBe(false);
  });

  it("needs the daemon.manage permission both ways", () => {
    expect(requiredPermissionForInbound(request)).toBe("daemon.manage");
  });
});
