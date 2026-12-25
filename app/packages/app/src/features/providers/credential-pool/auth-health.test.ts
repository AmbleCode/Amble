// Cases adapted from Hermes Agent apps/shared/src/provider-auth-health.test.ts (MIT, Copyright
// (c) 2025 Nous Research) at 7c55a190c. Label: hermes-conduit.
import { describe, expect, it } from "vitest";
import { applyAuthHealthChange, EMPTY_AUTH_HEALTH, type AuthHealthChange } from "./auth-health";

const stale: AuthHealthChange = {
  provider: "openai-codex",
  entryId: "e1",
  label: "Work Codex",
  status: "stale",
  reason: "terminal-authentication",
  checkedAt: 100,
};

describe("sign-in health reducer (hermes-conduit)", () => {
  it("announces a change into stale once, and not again for the same failure", () => {
    const first = applyAuthHealthChange(EMPTY_AUTH_HEALTH, stale);
    expect(first.announce).toBe(true);
    const again = applyAuthHealthChange(first.state, { ...stale, checkedAt: 200 });
    expect(again.announce).toBe(false);
    const different = applyAuthHealthChange(again.state, {
      ...stale,
      reason: "rate",
      checkedAt: 300,
    });
    expect(different.announce).toBe(true);
  });

  it("clears on healthy and announces a later failure again", () => {
    const first = applyAuthHealthChange(EMPTY_AUTH_HEALTH, stale);
    const healthy = applyAuthHealthChange(first.state, {
      ...stale,
      status: "healthy",
      reason: undefined,
      checkedAt: 200,
    });
    expect(healthy.announce).toBe(false);
    expect(applyAuthHealthChange(healthy.state, { ...stale, checkedAt: 300 }).announce).toBe(true);
  });

  it("ignores a check older than the one already applied", () => {
    const healthy = applyAuthHealthChange(EMPTY_AUTH_HEALTH, {
      ...stale,
      status: "healthy",
      reason: undefined,
      checkedAt: 500,
    });
    const late = applyAuthHealthChange(healthy.state, { ...stale, checkedAt: 400 });
    expect(late.announce).toBe(false);
    expect(late.state).toBe(healthy.state);
  });

  it("keeps entries of different accounts apart", () => {
    const a = applyAuthHealthChange(EMPTY_AUTH_HEALTH, stale);
    const b = applyAuthHealthChange(a.state, { ...stale, entryId: "e2", label: "Home Codex" });
    expect(b.announce).toBe(true);
    expect(Object.keys(b.state.entries)).toHaveLength(2);
  });
});
