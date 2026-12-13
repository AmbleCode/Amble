import { describe, expect, test } from "vitest";
import { chooseRestart, MINIMUM_DELAY_MS, RESET_GRACE_MS } from "./plan.js";

const now = Date.UTC(2026, 10, 28, 20, 0, 0);
const HOUR = 3_600_000;

describe("chooseRestart", () => {
  test("takes the soonest reported reset", () => {
    expect(
      chooseRestart(
        [
          { name: "Claude", reason: "usage", resetsAt: now + 5 * HOUR },
          { name: "Gemini Key", reason: "usage", resetsAt: now + HOUR },
          { name: "Codex", reason: "usage", resetsAt: now + 2 * HOUR },
        ],
        now,
      ),
    ).toEqual({ at: now + HOUR + RESET_GRACE_MS, resetsAt: now + HOUR, account: "Gemini Key" });
  });

  test("ignores accounts with no time or a past time", () => {
    expect(
      chooseRestart(
        [
          { name: "Unknown", reason: "usage" },
          { name: "Past", reason: "usage", resetsAt: now - 1 },
          { name: "Later", reason: "usage", resetsAt: now + HOUR },
        ],
        now,
      )?.account,
    ).toBe("Later");
  });

  test("never invents a time", () => {
    expect(chooseRestart([{ name: "Unknown", reason: "usage" }], now)).toBeNull();
    expect(chooseRestart([], now)).toBeNull();
  });

  test("request throttling alone is not a usage limit", () => {
    expect(chooseRestart([{ name: "Busy", reason: "rate", resetsAt: now + HOUR }], now)).toBeNull();
    expect(
      chooseRestart(
        [
          { name: "Throttled", reason: "rate", resetsAt: now + HOUR },
          { name: "Spent", reason: "usage", resetsAt: now + 2 * HOUR },
        ],
        now,
      )?.account,
    ).toBe("Throttled");
  });

  test("waits at least a minute", () => {
    expect(chooseRestart([{ name: "A", reason: "usage", resetsAt: now + 1 }], now)?.at).toBe(
      now + MINIMUM_DELAY_MS,
    );
  });
});
