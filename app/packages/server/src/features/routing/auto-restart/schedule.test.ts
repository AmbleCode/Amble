import { describe, expect, test } from "vitest";
import {
  AUTO_RESTART_PROMPT,
  AUTO_RESTART_PROMPT_LEGACY,
  CONTINUATION_DETAILS_TITLE,
  buildContinuationAttachment,
  continuationChildren,
  isAutoRestartPrompt,
  isAutoRestartSchedule,
} from "./schedule.js";

const target = { type: "agent" as const, agentId: "agent-1" };

describe("auto-restart prompt", () => {
  test("tells the parent to re-check provider subagents and keep child plans", () => {
    expect(AUTO_RESTART_PROMPT).toContain("Provider subagents cannot be resumed");
    expect(AUTO_RESTART_PROMPT).toContain("do not create another");
    expect(isAutoRestartPrompt(AUTO_RESTART_PROMPT)).toBe(true);
  });

  test("still recognises the prompt earlier builds saved", () => {
    expect(isAutoRestartPrompt(AUTO_RESTART_PROMPT_LEGACY)).toBe(true);
    expect(isAutoRestartPrompt("something else")).toBe(false);
    expect(
      isAutoRestartSchedule({
        name: "Auto Restart: will continue at 3:00 PM on Key 1",
        prompt: AUTO_RESTART_PROMPT_LEGACY,
        target,
      }),
    ).toBe(true);
  });
});

describe("continuation children", () => {
  const facts = [
    { agentId: "b", title: "Beta", goalStatus: "active" },
    { agentId: "a", title: "Alpha", goalStatus: "paused" },
    { agentId: "c", title: "Gamma", goalStatus: "usageLimited" },
    { agentId: "d", title: "Delta", goalStatus: "budgetLimited" },
    { agentId: "e", title: "Epsilon", goalStatus: "complete" },
    { agentId: "f", title: null },
  ];

  test("lists waiting, paused and limit-stopped goals only", () => {
    expect(continuationChildren({ facts, waiting: new Map() })).toEqual([
      { agentId: "a", title: "Alpha", state: "paused" },
      { agentId: "d", title: "Delta", state: "failed-on-limit" },
      { agentId: "c", title: "Gamma", state: "failed-on-limit" },
    ]);
  });

  test("a child that already waits keeps its plan and its due time", () => {
    const children = continuationChildren({
      facts,
      waiting: new Map([["b", "2026-11-28T21:00:00.000Z"]]),
    });
    expect(children).toContainEqual({
      agentId: "b",
      title: "Beta",
      state: "waiting",
      resetsAt: "2026-11-28T21:00:00.000Z",
    });
  });

  test("waiting wins over a limit goal; a goal without a title sorts by its id", () => {
    const children = continuationChildren({
      facts: [
        { agentId: "c", title: "Gamma", goalStatus: "usageLimited" },
        { agentId: "a", title: null, goalStatus: "paused" },
      ],
      waiting: new Map([["c", null]]),
    });
    expect(children).toHaveLength(2);
    expect(children).toContainEqual({ agentId: "c", title: "Gamma", state: "waiting" });
    expect(children).toContainEqual({ agentId: "a", title: null, state: "paused" });
  });

  test("stores reference facts only", () => {
    const attachment = buildContinuationAttachment({
      version: 1,
      interruptedAt: "2026-11-28T20:00:00.000Z",
      resetsAt: "2026-11-28T21:00:00.000Z",
      source: "routing",
      children: [{ agentId: "a", title: "Alpha", state: "paused" }],
    });
    expect(attachment).toMatchObject({
      type: "text",
      mimeType: "text/plain",
      title: CONTINUATION_DETAILS_TITLE,
    });
    expect(JSON.parse(attachment.text)).toEqual({
      version: 1,
      interruptedAt: "2026-11-28T20:00:00.000Z",
      resetsAt: "2026-11-28T21:00:00.000Z",
      source: "routing",
      children: [{ agentId: "a", title: "Alpha", state: "paused" }],
    });
  });
});
