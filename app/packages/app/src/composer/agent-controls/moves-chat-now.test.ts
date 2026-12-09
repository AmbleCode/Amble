import { describe, expect, test } from "vitest";
import { movesChatNow } from "./use-continue-on-provider";

describe("movesChatNow", () => {
  const failed = { supported: true, target: "claude-two", current: "claude", status: "error" };

  test.each([
    ["a chat whose last turn failed", failed, true],
    ["a finished chat", { ...failed, status: "idle" }, false],
    ["a running chat", { ...failed, status: "running" }, false],
    [
      "Amble Routing, whatever the chat did",
      { ...failed, target: "amble-routing", status: "idle" },
      true,
    ],
    ["the connection the chat is already on", { ...failed, target: "claude" }, false],
    ["a computer that cannot continue a chat", { ...failed, supported: false }, false],
  ])("%s", (_name, input, expected) => {
    expect(movesChatNow(input)).toBe(expected);
  });
});
