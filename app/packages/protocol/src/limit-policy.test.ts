import { describe, expect, test } from "vitest";
import {
  HostLimitPolicySchema,
  LIMIT_POLICY_LABEL,
  parseLimitPolicy,
  resolveLimitPolicy,
  waitsOnLimit,
} from "./limit-policy.js";

describe("When a limit is hit", () => {
  test("reads only the four known values", () => {
    for (const value of ["wait", "switch-then-wait", "switch", "ask"])
      expect(parseLimitPolicy(value)).toBe(value);
    for (const value of ["", "WAIT", "later", 1, null, undefined, {}])
      expect(parseLimitPolicy(value)).toBeNull();
  });

  test("the chat wins, then the workspace, then the Bot, then the host", () => {
    const chat = { [LIMIT_POLICY_LABEL]: "ask" };
    const bot = { [LIMIT_POLICY_LABEL]: "switch" };
    expect(resolveLimitPolicy({ chat, workspace: "wait", bot, host: "switch-then-wait" })).toEqual({
      policy: "ask",
      scope: "chat",
    });
    expect(resolveLimitPolicy({ chat: {}, workspace: "wait", bot, host: "switch" })).toEqual({
      policy: "wait",
      scope: "workspace",
    });
    expect(resolveLimitPolicy({ chat: {}, bot, host: "wait" })).toEqual({
      policy: "switch",
      scope: "bot",
    });
    expect(resolveLimitPolicy({ chat: {}, host: "wait" })).toEqual({
      policy: "wait",
      scope: "host",
    });
    expect(resolveLimitPolicy({})).toBeNull();
  });

  test("an unknown value at one scope falls through to the next", () => {
    expect(
      resolveLimitPolicy({
        chat: { [LIMIT_POLICY_LABEL]: "sometime" },
        bot: { [LIMIT_POLICY_LABEL]: "" },
        host: "wait",
      }),
    ).toEqual({ policy: "wait", scope: "host" });
  });

  test("only wait and switch-then-wait continue a chat after the reset", () => {
    expect(waitsOnLimit("wait")).toBe(true);
    expect(waitsOnLimit("switch-then-wait")).toBe(true);
    expect(waitsOnLimit("switch")).toBe(false);
    expect(waitsOnLimit("ask")).toBe(false);
    expect(waitsOnLimit(null)).toBe(false);
  });

  test("the host setting holds a default and per-workspace choices", () => {
    expect(HostLimitPolicySchema.parse({ default: "wait", workspaces: { "ws-1": "ask" } })).toEqual(
      { default: "wait", workspaces: { "ws-1": "ask" } },
    );
    expect(HostLimitPolicySchema.parse({})).toEqual({});
    expect(HostLimitPolicySchema.safeParse({ default: "later" }).success).toBe(false);
  });
});
