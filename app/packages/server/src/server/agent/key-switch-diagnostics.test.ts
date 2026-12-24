import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { keySwitchErrorDiagnostic, stillBusyAfterSettling } from "./key-switch-diagnostics.js";
import { ProviderOptionsValidationError } from "./provider-options.js";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

test("rejected provider settings are named without the settings themselves", () => {
  const error = new ProviderOptionsValidationError("private-connection", [
    { path: ["private_key"], message: "Unrecognized key: private_value" },
  ]);
  expect(keySwitchErrorDiagnostic(error)).toEqual({
    errorMessage: "Provider settings were not accepted (details redacted)",
  });
});

test("Amble's own code is logged without the text after it", () => {
  expect(
    keySwitchErrorDiagnostic(new Error("AMBLE_ROUTING_MODE_UNMAPPED: private details")),
  ).toEqual({
    errorMessage: "Provider session failed (error details redacted)",
    reasonCode: "AMBLE_ROUTING_MODE_UNMAPPED",
  });
  expect(keySwitchErrorDiagnostic(new Error("SK_LIVE_PRIVATE: rejected"))).toEqual({
    errorMessage: "Provider session failed (error details redacted)",
  });
});

test.each([
  ["spawn C:/Users/private/claude.exe ENOENT", "Provider program was not found"],
  ["401 Unauthorized for private-key", "Provider sign-in was rejected"],
  ["Model private-model not found", "Provider model is not available"],
])("%s is logged as a fixed description", (message, expected) => {
  expect(keySwitchErrorDiagnostic(new Error(message))).toEqual({
    errorMessage: `${expected} (details redacted)`,
  });
});

test("a host freeze does not use up the time a finished turn has to settle", async () => {
  let checks = 0;
  const settled = stillBusyAfterSettling(
    async () => {
      checks += 1;
      // The host freezes for 18 seconds while the turn is still winding down.
      if (checks === 1) vi.setSystemTime(Date.now() + 18_000);
      return checks < 4 ? "busy" : "safe";
    },
    () => {},
  );
  await vi.advanceTimersByTimeAsync(3_000);
  await expect(settled).resolves.toBe(false);
});

test("work that stays busy is still declined after about three seconds", async () => {
  let result: boolean | undefined;
  void stillBusyAfterSettling(
    async () => "busy",
    () => {},
  ).then((busy) => (result = busy));
  await vi.advanceTimersByTimeAsync(2_500);
  expect(result).toBeUndefined();
  await vi.advanceTimersByTimeAsync(1_000);
  expect(result).toBe(true);
});
