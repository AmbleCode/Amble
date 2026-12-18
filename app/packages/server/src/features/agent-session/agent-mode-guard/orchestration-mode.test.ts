import { describe, expect, it } from "vitest";
import { AGENT_PROVIDER_DEFINITIONS } from "@getpaseo/protocol/provider-manifest";
import { requestedTier } from "./guard.js";
import type { WorkerPermissionLevel } from "./orchestration-mode.js";
import { assertOrchestrationMode, selectOrchestrationMode } from "./orchestration-mode.js";

function modesFor(provider: string) {
  const definition = AGENT_PROVIDER_DEFINITIONS.find((entry) => entry.id === provider);
  if (!definition) throw new Error(`Unknown test provider: ${provider}`);
  return definition.modes;
}

describe("fixed orchestration worker permissions", () => {
  it.each<{
    provider: string;
    level: WorkerPermissionLevel;
    floor: boolean;
    expected: string;
  }>([
    { provider: "claude", level: "ask", floor: true, expected: "default" },
    { provider: "claude", level: "auto", floor: true, expected: "auto" },
    { provider: "claude", level: "full", floor: true, expected: "bypassPermissions" },
    { provider: "claude", level: "full", floor: false, expected: "auto" },
    { provider: "codex", level: "auto", floor: true, expected: "auto-review" },
    { provider: "codex", level: "full", floor: false, expected: "auto-review" },
    { provider: "opencode", level: "ask", floor: true, expected: "plan" },
    { provider: "opencode", level: "auto", floor: true, expected: "build" },
    { provider: "opencode", level: "full", floor: true, expected: "build" },
    {
      provider: "copilot",
      level: "full",
      floor: false,
      expected: "https://agentclientprotocol.com/protocol/session-modes#agent",
    },
    { provider: "omp", level: "ask", floor: true, expected: "ask" },
    { provider: "omp", level: "full", floor: false, expected: "write" },
  ])(
    "$provider at $level (floor=$floor) starts in $expected",
    ({ provider, level, floor, expected }) => {
      const modes = modesFor(provider);
      expect(
        selectOrchestrationMode({
          provider,
          level,
          modes,
          allowed: (id) => requestedTier(id, modes) > 1 || floor,
        }),
      ).toBe(expected);
    },
  );

  it("refuses a provider with no compatible mode instead of falling back to its default", () => {
    expect(() =>
      selectOrchestrationMode({
        provider: "codex",
        level: "ask",
        modes: modesFor("codex"),
      }),
    ).toThrow("No compatible orchestration permission mode for 'codex' at level 'ask'.");
    expect(() => selectOrchestrationMode({ provider: "pi", level: "ask", modes: [] })).toThrow(
      "No compatible orchestration permission mode for 'pi' at level 'ask'.",
    );
  });

  it("allows option-carried unattended execution only at Full with a provider floor", () => {
    expect(() =>
      assertOrchestrationMode({
        provider: "opencode",
        level: "full",
        modeId: "build",
        modes: modesFor("opencode"),
        unattended: true,
        unattendedCommandFloor: true,
      }),
    ).not.toThrow();
    expect(() =>
      assertOrchestrationMode({
        provider: "opencode",
        level: "full",
        modeId: "build",
        modes: modesFor("opencode"),
        unattended: true,
        unattendedCommandFloor: false,
      }),
    ).toThrow("exceed the orchestration setting 'full'");
    for (const level of ["ask", "auto"] as const) {
      expect(() =>
        assertOrchestrationMode({
          provider: "opencode",
          level,
          modeId: "build",
          modes: modesFor("opencode"),
          unattended: true,
          unattendedCommandFloor: true,
        }),
      ).toThrow(`exceed the orchestration setting '${level}'`);
    }
  });

  it("rejects unknown or less-restrictive resolved modes", () => {
    expect(() =>
      assertOrchestrationMode({
        provider: "claude",
        level: "ask",
        modeId: "auto",
        modes: modesFor("claude"),
        unattended: false,
      }),
    ).toThrow("exceed the orchestration setting 'ask'");
    expect(() =>
      assertOrchestrationMode({
        provider: "claude",
        level: "full",
        modeId: "unrecognized-mode",
        modes: modesFor("claude"),
        unattended: false,
      }),
    ).toThrow("exceed the orchestration setting 'full'");
    expect(() =>
      assertOrchestrationMode({
        provider: "claude",
        level: "ask",
        modeId: "default",
        modes: modesFor("claude"),
        unattended: false,
      }),
    ).not.toThrow();
  });
});
