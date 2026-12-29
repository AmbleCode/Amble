import { describe, expect, it } from "vitest";
import {
  BotComputerCallRequestSchema,
  BotComputerCallResponseSchema,
  isBotComputerEraseRequest,
} from "./bot-computer.js";

describe("the erase action on the computer request", () => {
  const request = { action: "erase", serverId: "host", dotId: "a" };

  it("names the Bot and nothing else", () => {
    const parsed = BotComputerCallRequestSchema.parse({
      type: "bot.computer.request",
      requestId: "r1",
      request,
    });
    expect(isBotComputerEraseRequest(parsed.request)).toBe(true);
    for (const bad of [
      { ...request, path: "C:/Users" },
      { ...request, dotId: "../x" },
      { ...request, dotId: "" },
    ]) {
      expect(
        BotComputerCallRequestSchema.safeParse({
          type: "bot.computer.request",
          requestId: "r1",
          request: bad,
        }).success,
      ).toBe(false);
    }
  });

  it("answers with what was removed", () => {
    const result = {
      type: "bot_computer_erased",
      serverId: "host",
      dotId: "a",
      removed: 3,
      remaining: 1,
    };
    const parsed = BotComputerCallResponseSchema.parse({
      type: "bot.computer.response",
      payload: { requestId: "r1", result, error: null },
    });
    expect(parsed.payload.result).toEqual(result);
  });
});
