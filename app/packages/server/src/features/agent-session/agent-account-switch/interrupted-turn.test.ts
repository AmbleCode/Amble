import { describe, expect, test } from "vitest";
import type { AgentTimelineItem } from "../../../server/agent/agent-sdk-types.js";
import { lastTurnWasCutOff } from "./interrupted-turn.js";

const asked: AgentTimelineItem = { type: "user_message", text: "Ship it." };
const replied: AgentTimelineItem = { type: "assistant_message", text: "Shipped." };
const failed: AgentTimelineItem = { type: "assistant_message", text: "[System Error] Limit hit." };
const notice: AgentTimelineItem = { type: "notification", level: "warning", message: "Waiting." };
const rows = (...items: AgentTimelineItem[]) => items.map((item) => ({ item }));

describe("lastTurnWasCutOff", () => {
  test.each([
    ["a failed turn, with notices after it", "Limit hit.", rows(asked, failed, notice), true],
    ["a request that failed before any reply", "Limit hit.", rows(asked), true],
    ["a failed recovery after a restart", "AGENT_RESTART_RECOVERY_FAILED: x", rows(replied), true],
    ["a finished reply", undefined, rows(asked, replied), false],
    ["a stopped turn", undefined, rows(asked), false],
    ["a finished reply whose later switch failed", "Could not start.", rows(asked, replied), false],
    ["an old failure that was since cleared", undefined, rows(asked, failed), false],
    ["an empty chat", "Could not start.", rows(), false],
  ])("%s", (_name, lastError, history, expected) => {
    expect(lastTurnWasCutOff(lastError, history)).toBe(expected);
  });
});
