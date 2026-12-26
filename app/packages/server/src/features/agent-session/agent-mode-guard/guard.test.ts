import { describe, expect, it } from "vitest";
import {
  AGENT_MODE_ESCALATION_DENIED,
  assertActorMayChangeMode,
  assertActorMayCreateWith,
  assertAgentModeChangeAllowed,
  callerCeiling,
  ceilingForNewSchedule,
  modeStateOfAgent,
  requestedTier,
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
    assertAgentModeChangeAllowed({
      requestedModeId: requested,
      caller,
      target,
      existing,
    });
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

describe("declared dangerous permission tier", () => {
  const modes = [{ id: "auto", colorTier: "moderate", permissionTier: "dangerous" }];

  it("ranks a requested mode as acting freely whatever its colour says", () => {
    expect(requestedTier("auto", modes)).toBe(1);
    expect(requestedTier("auto", [{ id: "auto", colorTier: "moderate" }])).toBeGreaterThan(1);
  });

  it("does not raise what a caller in that mode may hand out", () => {
    const caller = { provider: "plugin-provider", currentModeId: "auto" };
    expect(callerCeiling({ ...caller, modes })).toBe(
      callerCeiling({
        ...caller,
        modes: [{ id: "auto", colorTier: "moderate" }],
      }),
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

describe("the same mode id on another provider", () => {
  const create = (requested: string, caller: GuardModeState, modes?: GuardModeState["modes"]) =>
    attempt(requested, caller, { provider: "other", currentModeId: null, modes }, false);

  it("is ranked by its tier, not refused for the shared name", () => {
    expect(create("plan", state("plan", "opencode"))).not.toThrow();
    expect(create("default", state("default"), [{ id: "default" }])).not.toThrow();
    expect(
      create("auto", state("auto"), [{ id: "auto", permissionTier: "moderate" }]),
    ).not.toThrow();
  });

  it("is still refused when the other provider's mode is looser or unrecognised", () => {
    expect(create("auto", state("auto"), [{ id: "auto", permissionTier: "dangerous" }])).toThrow(
      AGENT_MODE_ESCALATION_DENIED,
    );
    expect(create("plan", state("plan"), [{ id: "plan", permissionTier: "safe" }])).toThrow(
      AGENT_MODE_ESCALATION_DENIED,
    );
    expect(create("plan", state("plan"), [{ id: "plan", isUnattended: true }])).toThrow(
      AGENT_MODE_ESCALATION_DENIED,
    );
    expect(create("paseo-custom", state("paseo-custom"))).toThrow(AGENT_MODE_ESCALATION_DENIED);
  });
});

describe("declared permission tier on a requested mode", () => {
  const declared = (permissionTier: string) => [{ id: "careful", permissionTier }];

  it("classifies a mode nothing else recognises", () => {
    expect(requestedTier("careful", declared("planning"))).toBe(4);
    expect(requestedTier("careful", declared("safe"))).toBe(3);
    expect(requestedTier("careful", declared("moderate"))).toBe(2);
    expect(requestedTier("careful", declared("dangerous"))).toBe(1);
    expect(requestedTier("careful", declared("anything-else"))).toBe(0);
    expect(requestedTier("careful", undefined)).toBe(0);
  });

  it("never loosens an id that already ranks lower, or the unattended flag", () => {
    expect(
      requestedTier("bypassPermissions", [{ id: "bypassPermissions", permissionTier: "safe" }]),
    ).toBe(1);
    expect(
      requestedTier("careful", [{ id: "careful", permissionTier: "safe", isUnattended: true }]),
    ).toBe(1);
  });

  it("does not raise what a caller may hand out", () => {
    const caller = { provider: "plugin-provider", currentModeId: "careful" };
    expect(callerCeiling({ ...caller, modes: declared("moderate") })).toBe(3);
    expect(callerCeiling({ ...caller, modes: declared("dangerous") })).toBe(3);
  });
});

describe("auto-accept held in provider options", () => {
  const agent = (currentModeId: string, own: boolean, effective?: boolean) =>
    callerCeiling(
      modeStateOfAgent({
        provider: "opencode",
        currentModeId,
        config: { providerOptions: { auto_accept: own } },
        ...(effective === undefined ? {} : { effectiveOptions: { auto_accept: effective } }),
      }),
    );

  it("lets an auto-accepting agent hand out what it already does", () => {
    expect(agent("build", true)).toBe(1);
    expect(agent("build", false, true)).toBe(1);
  });

  it("follows the options in force and leaves planning modes at their own ceiling", () => {
    expect(agent("build", false)).toBe(3);
    expect(agent("build", true, false)).toBe(3);
    expect(agent("plan", true)).toBe(4);
  });
});

describe("with the Owner's helper limit off", () => {
  const agents = {
    caller: { provider: "claude", currentModeId: "plan", availableModes: MODES },
    helper: { provider: "claude", currentModeId: "plan", availableModes: MODES },
  };
  const lookup = {
    getAgent: (id: string) => agents[id as keyof typeof agents] ?? null,
    limitsHelperFreedom: () => false,
  };
  const actor = { kind: "agent", callerAgentId: "caller" } as const;

  it("lets an agent give another agent a freer mode", () => {
    expect(() =>
      assertActorMayChangeMode(actor, lookup, "helper", "bypassPermissions"),
    ).not.toThrow();
    expect(() =>
      assertActorMayCreateWith({ actor, lookup, provider: "claude", modeId: "bypassPermissions" }),
    ).not.toThrow();
  });

  it("still refuses a freer mode for the agent itself", () => {
    expect(() => assertActorMayChangeMode(actor, lookup, "caller", "bypassPermissions")).toThrow(
      AGENT_MODE_ESCALATION_DENIED,
    );
  });
});
