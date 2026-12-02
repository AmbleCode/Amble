import { expect, test } from "vitest";
import { isDefiniteModelFailure, MODEL_RETRY_WINDOW_MS, modelRetryDelayMs } from "./model-retry";

test("retry delay backs off to a 2 second ceiling inside a 90 second window", () => {
  expect([0, 1, 2, 3, 40].map(modelRetryDelayMs)).toEqual([1000, 1500, 2000, 2000, 2000]);
  expect(MODEL_RETRY_WINDOW_MS).toBe(90_000);
});

test("only a provider with no usable account is a definite model failure", () => {
  expect(
    isDefiniteModelFailure({
      status: "error",
      error: "OpenCode has no connected providers. Authenticate using opencode auth login.",
    }),
  ).toBe(true);
  expect(
    isDefiniteModelFailure({
      status: "error",
      error: "OpenCode location C:\\x did not activate within 30000ms",
    }),
  ).toBe(false);
  expect(isDefiniteModelFailure({ status: "unavailable" })).toBe(false);
  expect(isDefiniteModelFailure(undefined)).toBe(false);
});
