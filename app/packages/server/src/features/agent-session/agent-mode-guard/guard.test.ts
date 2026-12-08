import { describe, expect, it } from "vitest";
import {
  AGENT_MODE_ESCALATION_DENIED,
  assertAgentModeChangeAllowed,
  ceilingForNewSchedule,
  type GuardModeState,
} from "./index.js";

const MODES = [
  { id: "default" },
  { id: "acceptEdits" },
  { id: "plan" },
  { id: "bypassPermissions", isUnattended: true },
  { id: "paseo-custom" },
  { id: "sneaky", isUnattended: true },
  { id: "labelled", colorTier: "dangerous" },
];

const state = (currentModeId: string | null, provider = "claude"): GuardModeState => ({
  provider,
  currentModeId,
  modes: MODES,
});

function attempt(
  requested: string,
  caller: GuardModeState,
  target: GuardModeState,
  existing = true,
) {
  return () =>
    assertAgentModeChangeAllowed({ requestedModeId: requested, caller, target, existing });
}

describe("agent mode escalation guard", () => {
  it("denies an agent raising another agent above the target's mode and its own", () => {
    expect(attempt("bypassPermissions", state("default"), state("default"))).toThrow(
      AGENT_MODE_ESCALATION_DENIED,
    );
    expect(attempt("acceptEdits", state("default"), state("default"))).toThrow(
      AGENT_MODE_ESCALATION_DENIED,
    );
    expect(attempt("bypassPermissions", state("acceptEdits"), state("plan"))).toThrow(
      AGENT_MODE_ESCALATION_DENIED,
    );
  });

  it("denies self-escalation", () => {
    const self = state("default");
    expect(attempt("bypassPermissions", self, self)).toThrow(AGENT_MODE_ESCALATION_DENIED);
    expect(attempt("acceptEdits", self, self)).toThrow(AGENT_MODE_ESCALATION_DENIED);
  });

  it("allows lowering, same-tier and plan changes", () => {
    expect(attempt("default", state("default"), state("bypassPermissions"))).not.toThrow();
    expect(attempt("plan", state("default"), state("bypassPermissions"))).not.toThrow();
    expect(attempt("plan", state("default"), state("default"))).not.toThrow();
    expect(attempt("default", state("default"), state("default"))).not.toThrow();
    expect(attempt("default", state("plan"), state("acceptEdits"))).not.toThrow();
  });

  it("allows a caller to grant up to its own tier", () => {
    expect(
      attempt("bypassPermissions", state("bypassPermissions"), state("default")),
    ).not.toThrow();
    expect(attempt("acceptEdits", state("bypassPermissions"), state("default"))).not.toThrow();
    expect(attempt("acceptEdits", state("acceptEdits"), state("plan"))).not.toThrow();
  });

  it("allows creating a worker at or below the caller and denies above it", () => {
    const worker = { provider: "claude", currentModeId: null, modes: MODES };
    expect(attempt("bypassPermissions", state("bypassPermissions"), worker, false)).not.toThrow();
    expect(attempt("default", state("acceptEdits"), worker, false)).not.toThrow();
    expect(attempt("bypassPermissions", state("default"), worker, false)).toThrow(
      AGENT_MODE_ESCALATION_DENIED,
    );
  });

  it("treats provider metadata as a permissive signal on the requested mode", () => {
    expect(attempt("sneaky", state("default"), state("default"))).toThrow(
      AGENT_MODE_ESCALATION_DENIED,
    );
    expect(attempt("labelled", state("default"), state("default"))).toThrow(
      AGENT_MODE_ESCALATION_DENIED,
    );
  });

  it("ranks an unrecognised id as the most permissive an agent could grant", () => {
    expect(attempt("mystery", state("bypassPermissions"), state("default"))).toThrow(
      AGENT_MODE_ESCALATION_DENIED,
    );
    expect(attempt("mystery", state("default"), state("default"))).toThrow(
      AGENT_MODE_ESCALATION_DENIED,
    );
    // Only exactly the caller's or the target's current id is allowed.
    expect(attempt("paseo-custom", state("paseo-custom"), state("default"))).not.toThrow();
    expect(attempt("paseo-custom", state("default"), state("paseo-custom"))).not.toThrow();
    expect(
      attempt("paseo-custom", state("paseo-custom", "opencode"), state("default", "claude")),
    ).toThrow(AGENT_MODE_ESCALATION_DENIED);
  });

  it("keeps build as ask-first and task/mask out of the ask pattern", () => {
    expect(attempt("build", state("default"), state("default"))).not.toThrow();
    expect(attempt("task-runner", state("default"), state("default"))).toThrow(
      AGENT_MODE_ESCALATION_DENIED,
    );
  });

  it("denies an unrecognised caller mode from granting above ask-first", () => {
    expect(attempt("acceptEdits", state("mystery"), state("default"))).toThrow(
      AGENT_MODE_ESCALATION_DENIED,
    );
    expect(attempt("plan", state("mystery"), state("default"))).not.toThrow();
  });

  it("treats a caller reporting no mode as ask-first, never above", () => {
    expect(attempt("default", state(null), state("plan"))).not.toThrow();
    expect(attempt("acceptEdits", state(null), state("default"))).toThrow(
      AGENT_MODE_ESCALATION_DENIED,
    );
  });

  it("denies raising a target whose current mode is unknown when above the caller", () => {
    expect(attempt("bypassPermissions", state("default"), state(null))).toThrow(
      AGENT_MODE_ESCALATION_DENIED,
    );
  });
});

it.each(["plan", "read-only"])(
  "a %s agent's schedule retains its ceiling even with auto-accept",
  (modeId) => {
    expect(
      ceilingForNewSchedule(
        { kind: "agent", callerAgentId: "creator" },
        {
          getAgent: () => ({
            provider: "claude",
            currentModeId: modeId,
            config: { featureValues: { auto_accept: true } },
          }),
        },
      ),
    ).toBe(4);
  },
);

it("a schedule inherits its creator's stored routing ceiling after a manual mode change", () => {
  expect(
    ceilingForNewSchedule(
      { kind: "agent", callerAgentId: "creator" },
      {
        getAgent: () => ({
          provider: "claude",
          currentModeId: "bypassPermissions",
        }),
        getRoutingModeCeiling: () => 3,
      },
    ),
  ).toBe(3);
});
