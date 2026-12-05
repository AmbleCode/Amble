import { describe, expect, it } from "vitest";
import {
  assertActorMayCreateWith,
  assertAgentFeatureChangeAllowed,
  assertScheduleWithinCeiling,
  callerCeiling,
  type GuardModeState,
} from "./index.js";

const state = (provider: string, featureValues: Record<string, unknown> = {}): GuardModeState => ({
  provider,
  currentModeId: "default",
  modes: undefined,
  featureValues,
});

describe("provider feature permission impact (F14b)", () => {
  it.each(["claude", "codex", "omp", "opencode", "copilot", "custom-acp", "plugin-provider"])(
    "%s cannot enable an undeclared flag or select a broader policy",
    (provider) => {
      for (const [featureId, value] of Object.entries({
        allow_all: true,
        approval_policy: "never",
        trust_all: 1,
        require_approval: false,
        permission_checks: "off",
      })) {
        expect(() =>
          assertAgentFeatureChangeAllowed({
            featureId,
            value,
            caller: state(provider),
            target: state(provider),
          }),
        ).toThrow("AGENT_MODE_ESCALATION_DENIED");
        expect(() =>
          assertScheduleWithinCeiling({ ceiling: 3, featureValues: { [featureId]: value } }),
        ).toThrow("AGENT_MODE_ESCALATION_DENIED");
      }
    },
  );

  it.each([
    ["claude", "fast_mode"],
    ["codex", "fast_mode"],
    ["codex", "service_tier"],
    ["codex", "plan_mode"],
    ["omp", "fast_mode"],
    ["cursor", "fast"],
    ["cursor", "thinking"],
    ["kimi", "thinking"],
  ])("keeps the reviewed harmless %s/%s feature available", (provider, featureId) => {
    expect(() =>
      assertAgentFeatureChangeAllowed({
        featureId,
        value: true,
        caller: state(provider),
        target: null,
      }),
    ).not.toThrow();
    expect(() =>
      assertScheduleWithinCeiling({ provider, ceiling: 3, featureValues: { [featureId]: true } }),
    ).not.toThrow();
  });

  it("does not trust a plugin merely reusing a harmless built-in id", () => {
    expect(() =>
      assertAgentFeatureChangeAllowed({
        featureId: "fast_mode",
        value: true,
        caller: state("plugin-provider"),
        target: null,
      }),
    ).toThrow("AGENT_MODE_ESCALATION_DENIED");
  });

  it.each(["plugin-provider", "toString", "__proto__"])(
    "fails closed for absent opaque state on %s",
    (provider) => {
      expect(() =>
        assertAgentFeatureChangeAllowed({
          featureId: "approval_policy",
          value: undefined,
          caller: state(provider),
          target: state(provider),
        }),
      ).toThrow("AGENT_MODE_ESCALATION_DENIED");
    },
  );

  it("copies only the same value on the same provider and preserves an unchanged target", () => {
    const caller = state("custom-acp", { approval_policy: "on-request" });
    const attempt =
      (value: unknown, target = state("custom-acp")) =>
      () =>
        assertAgentFeatureChangeAllowed({ featureId: "approval_policy", value, caller, target });
    expect(attempt("on-request")).not.toThrow();
    expect(attempt("never")).toThrow("AGENT_MODE_ESCALATION_DENIED");
    expect(attempt("on-request", state("plugin-provider"))).toThrow("AGENT_MODE_ESCALATION_DENIED");
    expect(attempt("never", state("custom-acp", { approval_policy: "never" }))).not.toThrow();
    expect(attempt(false)).toThrow("AGENT_MODE_ESCALATION_DENIED");
  });

  it("unknown enabled features never promote the caller's mode ceiling", () => {
    expect(
      callerCeiling(
        state("custom-acp", { allow_all: true, approval_policy: "never", bypass_cache: true }),
      ),
    ).toBe(3);
    expect(callerCeiling(state("opencode", { auto_accept: true }))).toBe(1);
  });

  it("checks unknown features at creation even when no explicit mode is supplied", () => {
    const caller = {
      provider: "custom-acp",
      currentModeId: "default",
      config: { featureValues: {} },
    };
    const lookup = { getAgent: () => caller };
    expect(() =>
      assertActorMayCreateWith({
        actor: { kind: "agent", callerAgentId: "caller" },
        lookup,
        provider: "custom-acp",
        featureValues: { allow_all: true },
      }),
    ).toThrow("AGENT_MODE_ESCALATION_DENIED");
    expect(() =>
      assertActorMayCreateWith({
        actor: undefined,
        lookup,
        provider: "custom-acp",
        featureValues: { approval_policy: "never" },
      }),
    ).toThrow("AGENT_MODE_ESCALATION_DENIED");
  });
  describe("provider options inherited from the calling agent", () => {
    const held = {
      sandbox_mode: "workspace-write",
      sandbox_workspace_write: { writable_roots: ["/tmp/shared"] },
    };
    const caller = {
      provider: "codex",
      currentModeId: "default",
      config: { featureValues: {}, providerOptions: held },
    };
    const create = (provider: string, featureValues: Record<string, unknown>) =>
      assertActorMayCreateWith({
        actor: { kind: "agent", callerAgentId: "caller" },
        lookup: { getAgent: () => caller },
        provider,
        featureValues,
      });

    it("allows options deep-equal to the parent's own", () => {
      expect(() => create("codex", structuredClone(held))).not.toThrow();
    });

    it("denies a differing value", () => {
      expect(() => create("codex", { ...held, sandbox_mode: "danger-full-access" })).toThrow(
        "AGENT_MODE_ESCALATION_DENIED",
      );
      expect(() =>
        create("codex", { ...held, sandbox_workspace_write: { writable_roots: ["/"] } }),
      ).toThrow("AGENT_MODE_ESCALATION_DENIED");
    });

    it("denies an extra key beyond what the parent holds", () => {
      expect(() => create("codex", { ...held, approval_policy: "never" })).toThrow(
        "AGENT_MODE_ESCALATION_DENIED",
      );
    });

    it("never inherits across providers", () => {
      expect(() => create("claude", structuredClone(held))).toThrow("AGENT_MODE_ESCALATION_DENIED");
    });
  });
});
