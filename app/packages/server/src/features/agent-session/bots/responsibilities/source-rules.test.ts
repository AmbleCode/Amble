import { describe, expect, test, vi } from "vitest";
import {
  compareSourceRuleObservation,
  sourceRuleNextCheck,
  type SourceRuleObservation,
  type SourceRulePolicy,
} from "./source-rules.js";
const policyDigest = "a".repeat(64);
const slots = [{ slot: "first", seal: "sealed-source" }];
const observation = (fingerprint = "b".repeat(64)): SourceRuleObservation => ({
  ...slots[0]!,
  actionId: "fixed-action",
  effectSequence: 1,
  fingerprint,
  assertCurrent: vi.fn(),
});
const compare = (
  observations = [observation()],
  previous = null as ReturnType<typeof compareSourceRuleObservation>["baseline"] | null,
) => compareSourceRuleObservation({ policyDigest, expectedSlots: slots, previous, observations });
describe("receipt-backed source rule decisions", () => {
  test("first complete observation establishes a quiet baseline", () => {
    expect(compare().kind).toBe("initial-baseline");
  });
  test("new action and operational wake identities cannot invent a content change", () => {
    const first = compare();
    const next = { ...observation(), actionId: "new-wake-action", effectSequence: 2 };
    expect(compare([next], first.baseline).kind).toBe("unchanged");
  });
  test("an actual complete changed fingerprint produces one changed decision", () => {
    const first = compare();
    const next = compare([observation("c".repeat(64))], first.baseline);
    expect(next.kind).toBe("changed");
    expect(compare([observation("c".repeat(64))], next.baseline).kind).toBe("unchanged");
  });
  test("a deliberately reviewed new policy establishes a new quiet baseline", () => {
    const first = compare();
    expect(
      compareSourceRuleObservation({
        policyDigest: "d".repeat(64),
        expectedSlots: slots,
        previous: first.baseline,
        observations: [observation("c".repeat(64))],
      }).kind,
    ).toBe("initial-baseline");
  });
  test("source replacement under unchanged policy is stale, not a data event", () => {
    const first = compare();
    expect(() =>
      compareSourceRuleObservation({
        policyDigest,
        expectedSlots: [{ slot: "first", seal: "replaced" }],
        previous: first.baseline,
        observations: [{ ...observation(), seal: "replaced" }],
      }),
    ).toThrow("SONG_RESPONSIBILITY_STALE");
  });
  test("missing receipt coverage cannot be called unchanged", () => {
    expect(() => compare([])).toThrow("SONG_RESPONSIBILITY_STALE");
  });
  test("duplicate source slots/action reuse cannot manufacture full coverage", () => {
    expect(() =>
      compareSourceRuleObservation({
        policyDigest,
        expectedSlots: [...slots, { slot: "second", seal: "other" }],
        previous: null,
        observations: [observation(), observation()],
      }),
    ).toThrow("SONG_RESPONSIBILITY_STALE");
  });
  test("late original/source withdrawal propagates from the retained guard", () => {
    const error = new Error("source-revoked");
    const current = observation();
    vi.mocked(current.assertCurrent)
      .mockImplementationOnce(() => undefined)
      .mockImplementationOnce(() => {
        throw error;
      });
    expect(() => compare([current])).toThrow(error);
  });
});
const policy: SourceRulePolicy = {
  mode: "scheduled-source-change",
  comparisonVersion: 1,
  everyMs: 60_000,
  maxUnchangedEveryMs: 240_000,
};
const nextInput = () => ({
  policy,
  decision: "initial-baseline" as const,
  unchangedCount: 0,
  wakesUsed: 1,
  maxWakes: 8,
  expiresAt: "2026-01-02T00:00:00.000Z",
  now: Date.parse("2026-01-01T00:00:00.000Z"),
});
describe("host-owned source-check cadence", () => {
  test("initial baseline uses the reviewed interval and never an overdue catch-up time", () => {
    const input = nextInput();
    expect(sourceRuleNextCheck(input)).toMatchObject({
      kind: "next",
      at: "2026-01-01T00:01:00.000Z",
      intervalMs: 60_000,
    });
  });
  test("unchanged backoff is capped and changed content restores base cadence", () => {
    expect(
      sourceRuleNextCheck({ ...nextInput(), decision: "unchanged", unchangedCount: 99 }),
    ).toMatchObject({ kind: "next", intervalMs: 240_000 });
    expect(
      sourceRuleNextCheck({ ...nextInput(), decision: "changed", unchangedCount: 99 }),
    ).toMatchObject({ kind: "next", intervalMs: 60_000, unchangedCount: 0 });
  });
  test("exhausted budget stops without inventing objective completion", () => {
    expect(sourceRuleNextCheck({ ...nextInput(), wakesUsed: 8 })).toEqual({
      kind: "stopped",
      reason: "wake-budget-exhausted",
    });
  });
  test("a next slot at or after expiry is not reserved", () => {
    expect(
      sourceRuleNextCheck({
        ...nextInput(),
        expiresAt: "2026-01-01T00:01:00.000Z",
      }),
    ).toEqual({ kind: "stopped", reason: "no-slot-before-expiry" });
  });
  test("an unreviewed interval or inverted cap is invalid", () => {
    expect(() =>
      sourceRuleNextCheck({
        ...nextInput(),
        policy: { ...policy, everyMs: 1 },
      }),
    ).toThrow("SONG_RESPONSIBILITY_INVALID");
    expect(() =>
      sourceRuleNextCheck({
        ...nextInput(),
        policy: { ...policy, maxUnchangedEveryMs: 30_000 },
      }),
    ).toThrow("SONG_RESPONSIBILITY_INVALID");
  });
});

test("the decision retains the original source guard through a later atomic checkpoint boundary", async () => {
  const revoked = new Error("revoked-after-comparison");
  let allowed = true;
  const current = observation();
  current.assertCurrent = () => {
    if (!allowed) throw revoked;
  };
  const decision = compare([current]);
  await Promise.resolve();
  allowed = false;
  expect(() => decision.assertCurrent()).toThrow(revoked);
});
test("a receiver-dependent source guard retains its original receiver", () => {
  const revoked = new Error("receiver-revoked");
  const current = {
    ...observation(),
    allowed: true,
    assertCurrent() {
      if (!this.allowed) throw revoked;
    },
  };
  const decision = compare([current]);
  expect(() => decision.assertCurrent()).not.toThrow();
  current.allowed = false;
  expect(() => decision.assertCurrent()).toThrow(revoked);
});
test("replacing a returned guard property cannot replace the retained original proof", () => {
  const revoked = new Error("original-proof-retired");
  let allowed = true;
  const current = observation();
  current.assertCurrent = () => {
    if (!allowed) throw revoked;
  };
  const decision = compare([current]);
  current.assertCurrent = () => undefined;
  allowed = false;
  expect(() => decision.assertCurrent()).toThrow(revoked);
});
test("duplicate configured slot identities are invalid before comparison", () => {
  expect(() =>
    compareSourceRuleObservation({
      policyDigest,
      expectedSlots: [...slots, ...slots],
      previous: null,
      observations: [observation(), observation()],
    }),
  ).toThrow("SONG_RESPONSIBILITY_INVALID");
});
test("alias slots cannot cause two observations of the same sealed source", () => {
  expect(() =>
    compareSourceRuleObservation({
      policyDigest,
      expectedSlots: [...slots, { slot: "alias", seal: slots[0]!.seal }],
      previous: null,
      observations: [observation(), { ...observation(), slot: "alias", actionId: "other" }],
    }),
  ).toThrow("SONG_RESPONSIBILITY_INVALID");
});
test("distinct sources cannot reuse one action as their two coverage receipts", () => {
  expect(() =>
    compareSourceRuleObservation({
      policyDigest,
      expectedSlots: [...slots, { slot: "second", seal: "other-seal" }],
      previous: null,
      observations: [
        observation(),
        { ...observation(), slot: "second", seal: "other-seal", effectSequence: 2 },
      ],
    }),
  ).toThrow("SONG_RESPONSIBILITY_STALE");
});
test("an already elapsed expiry is distinct from a future deadline with no remaining slot", () => {
  expect(
    sourceRuleNextCheck({
      ...nextInput(),
      expiresAt: "2025-12-31T23:59:59.000Z",
    }),
  ).toEqual({ kind: "stopped", reason: "expired" });
});
test("host cadence rejects a budget above the accepted responsibility limit", () => {
  expect(() => sourceRuleNextCheck({ ...nextInput(), maxWakes: 10_001 })).toThrow(
    "SONG_RESPONSIBILITY_INVALID",
  );
});
