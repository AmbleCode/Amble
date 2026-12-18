import { describe, expect, test } from "vitest";
import { evaluateMonthlyLimit, localMonthBounds, spendLimitMessage } from "./spend-limit.js";

describe("monthly spend limit", () => {
  test("local month bounds follow the calendar month", () => {
    const bounds = localMonthBounds(new Date(2026, 11, 18, 15, 30));
    expect(bounds.start).toBe(new Date(2026, 11, 1).toISOString());
    expect(bounds.end).toBe(new Date(2027, 0, 1).toISOString());
  });

  test("no cap never limits", () => {
    const state = evaluateMonthlyLimit({
      limitUsd: null,
      summary: { costUsd: 12, priced: 2, replies: 2 },
      now: new Date(2026, 11, 18),
    });
    expect(state.limited).toBe(false);
    expect(state.remainingUsd).toBeNull();
    expect(state.spentUsd).toBe(12);
  });

  test("priced cost at or over the cap blocks, below it does not", () => {
    const below = evaluateMonthlyLimit({
      limitUsd: 50,
      summary: { costUsd: 12.5, priced: 3, replies: 3 },
      now: new Date(2026, 11, 18),
    });
    expect(below).toMatchObject({ limited: false, spentUsd: 12.5, remainingUsd: 37.5 });
    const at = evaluateMonthlyLimit({
      limitUsd: 50,
      summary: { costUsd: 50, priced: 3, replies: 3 },
      now: new Date(2026, 11, 18),
    });
    expect(at.limited).toBe(true);
    expect(at.remainingUsd).toBe(0);
    expect(spendLimitMessage(at)).toContain("$50");
    expect(spendLimitMessage(at)).toContain("$50 of $50");
  });

  test("unpriced replies are reported but do not consume the cap", () => {
    const state = evaluateMonthlyLimit({
      limitUsd: 10,
      summary: { costUsd: null, priced: 0, replies: 4 },
      now: new Date(2026, 11, 18),
    });
    expect(state).toMatchObject({ limited: false, spentUsd: 0, remainingUsd: 10, unpriced: 4 });
  });

  test("an invalid cap is treated as no cap", () => {
    const state = evaluateMonthlyLimit({
      limitUsd: Number.NaN,
      summary: { costUsd: 99, priced: 1, replies: 1 },
    });
    expect(state.limitUsd).toBeNull();
    expect(state.limited).toBe(false);
  });
});
