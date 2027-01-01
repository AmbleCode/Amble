import { describe, expect, it } from "vitest";
import { z } from "zod";
import { describeConnectionFailure } from "./connection-failure";
import { directRequestFailureMessage, pairingErrorMessage } from "./pairing-error";

/** Every refusal a device can be shown while pairing or reconnecting. */
const DEVICE_CODES = [
  "OWNER_ACCESS_LIMIT",
  "OWNER_ACCESS_REVOKED",
  "OWNER_ACCOUNT_DENIED",
  "OWNER_ACCOUNT_TIMEOUT",
  "OWNER_ADMISSION_DENIED",
  "OWNER_ADMISSION_UNAVAILABLE",
  "OWNER_BUFFER_LIMIT",
  "OWNER_CONNECTION_CLOSED",
  "OWNER_CONNECTION_FAILED",
  "OWNER_CONNECTION_UNAVAILABLE",
  "OWNER_CREDENTIAL_DENIED",
  "OWNER_ENROLLMENT_BUSY",
  "OWNER_ENROLLMENT_HOST_MISMATCH",
  "OWNER_HOST_LIMIT",
  "OWNER_HOST_UPDATE_REQUIRED",
  "OWNER_IDENTITY_DENIED",
  "OWNER_INVITATION_DENIED",
  "OWNER_INVITATION_INVALID",
  "OWNER_INVITATION_TYPE_MISMATCH",
  "OWNER_LAN_DENIED",
  "OWNER_NATIVE_CLIENT_REQUIRED",
  "OWNER_PAIRING_RATE_LIMITED",
  "OWNER_PERMISSION_DENIED",
  "OWNER_RECORD_LIMIT",
  "OWNER_REPAIR_REQUIRED",
  "PAIRING_IDENTITY_DENIED",
  "PAIRING_IDENTITY_REQUIRED",
  "PAIRING_LIMIT_REACHED",
  "PAIRING_REQUEST_FAILED",
  "PAIRING_RUNTIME_UPDATE_REQUIRED",
  "PAIRING_STORAGE_REPAIR_REQUIRED",
];

describe("pairing errors", () => {
  it("never shows a schema error as JSON", () => {
    const failure = z.enum(["a"]).safeParse("b").error!;
    const message = pairingErrorMessage(failure, "fallback");
    expect(message).toContain("different version of Amble");
    expect(message).not.toContain("invalid_value");
    expect(pairingErrorMessage(new Error(failure.message), "fallback")).toBe(message);
  });

  it.each(DEVICE_CODES)("has its own sentence for %s", (code) => {
    const fallback = describeConnectionFailure("SOMETHING_UNKNOWN")!.message;
    const message = pairingErrorMessage(new Error(code), "fallback");
    expect(message).not.toBe(fallback);
    expect(message).not.toBe("fallback");
  });

  it("keeps a readable message", () => {
    expect(pairingErrorMessage(new Error("Scan a new code."), "fallback")).toBe("Scan a new code.");
  });

  it("says a computer could not be reached only when it did not answer", () => {
    for (const stage of ["transport", "timeout", "endpoint"])
      expect(directRequestFailureMessage({ stage })).toContain("Couldn't reach");
    for (const stage of ["http_status", "acknowledgement"]) {
      expect(directRequestFailureMessage({ stage })).toContain("answered");
      expect(directRequestFailureMessage({ stage })).not.toContain("Couldn't reach");
    }
  });
});

it("offers Nearby when relay links need Premium", () => {
  expect(pairingErrorMessage(new Error("RELAY_PLAN_REQUIRED"), "fallback")).toBe(
    "This computer needs Premium for relay links. On the same Wi-Fi, use Nearby.",
  );
});
