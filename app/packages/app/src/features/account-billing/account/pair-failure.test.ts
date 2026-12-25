import { expect, test } from "vitest";
import { describePairingFailure } from "./pair-failure";

test("a bounded pairing error keeps its code and actionable sentence", () => {
  expect(describePairingFailure(new Error("OWNER_ACCOUNT_DENIED"))).toEqual({
    code: "OWNER_ACCOUNT_DENIED",
    message: expect.stringContaining("does not own this computer"),
  });
});

test("a code wrapped in an IPC message is still read", () => {
  const error = new Error(
    "Error invoking remote method 'amble:remote-owner:enrollAccount': Error: ACCOUNT_AUTH_REQUIRED",
  );
  expect(describePairingFailure(error).code).toBe("ACCOUNT_AUTH_REQUIRED");
});

test("an unbounded failure becomes the generic pairing code, never raw text", () => {
  const failure = describePairingFailure(new Error("private token and response body"));
  expect(failure.code).toBe("PAIRING_REQUEST_FAILED");
  expect(failure.message).not.toContain("private token");
});

test("a non-error refusal is bounded too", () => {
  expect(describePairingFailure("boom").code).toBe("PAIRING_REQUEST_FAILED");
});
