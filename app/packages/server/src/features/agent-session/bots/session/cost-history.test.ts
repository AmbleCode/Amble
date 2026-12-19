import { describe, expect, test, vi } from "vitest";
import {
  botsSessionFeatureFlags,
  createBotsSessionHandler,
  type BotsSessionServices,
} from "./index.js";

const request = {
  type: "bot.cost-history.request",
  requestId: "costs-1",
  request: { action: "get", botId: "bot-1", days: 30, today: "2026-12-16" },
} as const;

describe("Bot cost history permissions", () => {
  test("is only advertised when an Owner session has the service", () => {
    const allowed = botsSessionFeatureFlags({
      allowsBotPages: () => true,
      allowsBotCapability: (feature) => feature === "costHistory",
    } as never);
    expect(allowed.botCostHistory).toBe(true);
    const denied = botsSessionFeatureFlags({
      allowsBotPages: () => true,
      allowsBotCapability: () => false,
    } as never);
    expect(denied.botCostHistory).toBe(false);
  });

  test("refuses a non-owner before reading and returns an Owner's result", async () => {
    let allowed = false;
    const read = vi.fn(async () => ({ botId: "bot-1", days: [] }));
    const emit = vi.fn();
    const handler = createBotsSessionHandler({
      services: { costHistory: { read } } as unknown as BotsSessionServices,
      ownerAllowed: () => allowed,
      callerId: () => "viewer",
      authorizeAgent: async () => false,
      signal: () => new AbortController().signal,
      emit,
    });
    expect(handler.allows("costHistory")).toBe(false);
    await expect(handler.dispatch(request)).rejects.toThrow("BOT_COST_HISTORY_DENIED");
    expect(read).not.toHaveBeenCalled();
    allowed = true;
    expect(handler.allows("costHistory")).toBe(true);
    await handler.dispatch(request);
    expect(read).toHaveBeenCalledWith({ ownerAllowed: expect.any(Function) }, request.request);
    expect(emit).toHaveBeenCalledWith({
      type: "bot.cost-history.response",
      payload: { requestId: "costs-1", result: { botId: "bot-1", days: [] }, error: null },
    });
  });

  test("drops a late result after authority is revoked", async () => {
    let allowed = true;
    let finish!: (value: { botId: string; days: [] }) => void;
    const read = vi.fn(
      () =>
        new Promise<{ botId: string; days: [] }>((resolve) => {
          finish = (value) => resolve(value);
        }),
    );
    const emit = vi.fn();
    const handler = createBotsSessionHandler({
      services: { costHistory: { read } } as unknown as BotsSessionServices,
      ownerAllowed: () => allowed,
      callerId: () => "owner",
      authorizeAgent: async () => true,
      signal: () => new AbortController().signal,
      emit,
    });
    const pending = handler.dispatch(request);
    allowed = false;
    finish({ botId: "bot-1", days: [] });
    await pending;
    expect(emit).not.toHaveBeenCalled();
  });
});
