import { describe, expect, it } from "vitest";
import { countRunningAgents, isRunningAgentStatus } from "./index.js";

describe("keep-awake agents", () => {
  it("counts starting and running agents, including background ones", () => {
    expect(
      countRunningAgents([
        { lifecycle: "running" },
        { lifecycle: "initializing" },
        { lifecycle: "idle" },
        { lifecycle: "error" },
        { lifecycle: "closed" },
        { lifecycle: null },
        {},
      ]),
    ).toBe(2);
    expect(countRunningAgents([])).toBe(0);
  });

  it("recognizes only starting and running statuses", () => {
    expect(isRunningAgentStatus("running")).toBe(true);
    expect(isRunningAgentStatus("initializing")).toBe(true);
    expect(isRunningAgentStatus("idle")).toBe(false);
    expect(isRunningAgentStatus(undefined)).toBe(false);
  });
});
