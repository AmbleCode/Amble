import { buildTaskModePrompt } from "@getpaseo/client/internal/task-mode";
import { describe, expect, it } from "vitest";
import { queuedRunOptions, queuedTaskMode } from "./task-mode.js";

describe("queued task modes", () => {
  it.each(["plan", "debug", "ask", "multitask"] as const)("reads %s from the framing", (mode) => {
    const prompt = buildTaskModePrompt({ mode, text: "look at the build" });
    expect(queuedTaskMode(prompt)).toBe(mode);
    expect(queuedTaskMode([{ type: "text", text: prompt }])).toBe(mode);
    expect(queuedRunOptions(prompt)).toEqual({ taskMode: mode, goalUserRequest: true });
  });

  it("leaves an ordinary message alone", () => {
    expect(queuedTaskMode("look at the build")).toBeUndefined();
    expect(queuedRunOptions("look at the build")).toEqual({});
  });

  it("never turns on Manager mode from text", () => {
    expect(
      queuedTaskMode(buildTaskModePrompt({ mode: "manager", text: "coordinate" })),
    ).toBeUndefined();
  });
});
