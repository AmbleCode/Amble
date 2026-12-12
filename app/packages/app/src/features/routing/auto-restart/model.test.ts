import { describe, expect, it } from "vitest";
import {
  autoRestartText,
  findAutoRestart,
  LIMIT_POLICY_OPTIONS,
  limitPolicyChoice,
  limitPolicyHint,
  withHostLimitPolicy,
} from "./model";

describe("auto restart notice model", () => {
  it("finds only the automatic continuation among background work", () => {
    const items = [{ kind: "heartbeat" }, { kind: "auto-restart" }];
    expect(findAutoRestart(items)).toBe(items[1]);
    expect(findAutoRestart([{ kind: "heartbeat" }])).toBeNull();
    expect(findAutoRestart(null)).toBeNull();
  });

  it("shows the host's sentence without the marker", () => {
    expect(autoRestartText("Auto Restart: will continue at 9:00 PM on Gemini Key")).toBe(
      "Will continue at 9:00 PM on Gemini Key",
    );
    expect(autoRestartText(null)).toBe("Will continue when the limit resets");
  });
});

describe("When a limit is hit", () => {
  it("offers no choice first, then the four policies", () => {
    expect(LIMIT_POLICY_OPTIONS.map((option) => option.value)).toEqual([
      "default",
      "wait",
      "switch-then-wait",
      "switch",
      "ask",
    ]);
    expect(LIMIT_POLICY_OPTIONS.map((option) => option.label)).toEqual([
      "Switching chats only",
      "Wait",
      "Switch, then wait",
      "Switch only",
      "Ask",
    ]);
  });

  it("reads the host default, with no choice as the first option", () => {
    expect(limitPolicyChoice({ default: "wait" })).toBe("wait");
    expect(limitPolicyChoice({})).toBe("default");
    expect(limitPolicyChoice(undefined)).toBe("default");
  });

  it("explains each choice", () => {
    for (const option of LIMIT_POLICY_OPTIONS) expect(limitPolicyHint(option.value)).toBeTruthy();
    expect(limitPolicyHint("wait")).toContain("same account");
  });

  it("changes the default and keeps workspace choices", () => {
    const workspaces = { "ws-1": "ask" as const };
    expect(withHostLimitPolicy({ default: "ask", workspaces }, "wait")).toEqual({
      default: "wait",
      workspaces,
    });
    expect(withHostLimitPolicy({ default: "ask", workspaces }, "default")).toEqual({ workspaces });
    expect(withHostLimitPolicy(undefined, "switch")).toEqual({ default: "switch" });
  });
});
