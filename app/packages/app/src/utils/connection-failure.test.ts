import { afterEach, expect, test, vi } from "vitest";
import { diagnosticCodeFor } from "./diagnostic-codes";
import {
  connectionFailureCode,
  describeConnectionFailure,
  RELAY_ALLOWANCE_EXHAUSTED_CODE,
} from "./connection-failure";
const platform = vi.hoisted(() => ({ os: "android" }));
vi.mock("react-native", () => ({
  Platform: {
    get OS() {
      return platform.os;
    },
  },
}));
afterEach(() => {
  vi.unstubAllEnvs();
  platform.os = "android";
});

test("iOS connection recovery names limits without advertising or routing upgrades", () => {
  platform.os = "ios";
  vi.stubEnv("EXPO_PUBLIC_IOS_SUBSCRIPTIONS_DISABLED", "true");
  for (const code of ["ACCOUNT_CLIENT_LIMIT", "PREVIEW_PAID_REQUIRED"]) {
    const result = describeConnectionFailure(code)!;
    expect(result.code).toBe(diagnosticCodeFor(code));
    expect(result.message).not.toMatch(/upgrade|Pro|subscription|plan/);
    expect(result.message).toMatch(/Disconnect another device|local network/);
  }
});

test("each failure condition reads differently and names its own cause", () => {
  const conditions = [
    "OWNER_ACCOUNT_DENIED",
    "OWNER_ADMISSION_DENIED",
    "OWNER_ADMISSION_UNAVAILABLE",
    "OWNER_CREDENTIAL_DENIED",
    "OWNER_ENROLLMENT_HOST_MISMATCH",
    "OWNER_ENROLLMENT_ROUTE_DENIED",
    "OWNER_OVERLAY_DENIED",
    "OWNER_OVERLAY_UNAVAILABLE",
    "OWNER_REPAIR_REQUIRED",
    "OWNER_STORAGE_UNAVAILABLE",
    "PAIRING_IDENTITY_DENIED",
    "PAIRING_STORAGE_REPAIR_REQUIRED",
    "PREVIEW_DISCONNECTED",
    "PREVIEW_CONNECTION_TIMEOUT",
    "PREVIEW_PAID_REQUIRED",
    "PREVIEW_ACCESS_REVOKED",
    "PREVIEW_ACCESS_UNAVAILABLE",
    "E2EE_UPDATE_REQUIRED",
  ];
  const messages = conditions.map((code) => describeConnectionFailure(code)?.message ?? "");
  for (const [index, code] of conditions.entries()) {
    // A legacy code is surfaced as its descriptive successor (docs/error-codes.md).
    expect(describeConnectionFailure(code)).toEqual({
      code: diagnosticCodeFor(code),
      message: messages[index],
    });
    expect(messages[index]!.length).toBeGreaterThan(20);
  }
  // Distinct conditions must not collapse to one generic sentence.
  expect(new Set(messages).size).toBe(conditions.length);
  expect(describeConnectionFailure("PREVIEW_DISCONNECTED")!.code).toBe(
    "PREVIEW_TRANSPORT_DISCONNECTED",
  );
  expect(describeConnectionFailure("PREVIEW_DISCONNECTED")!.message).toMatch(/offline|relay/i);
  expect(describeConnectionFailure("PREVIEW_PAID_REQUIRED")!.message).toMatch(
    /plan|Amble Premium/i,
  );
  expect(describeConnectionFailure("PREVIEW_ACCESS_REVOKED")!.message).toMatch(/revoked/i);
  expect(describeConnectionFailure("OWNER_ACCOUNT_DENIED")!.message).toMatch(/account/i);
});

test("connect and liveness timeouts say the computer was unresponsive, not a generic failure", () => {
  for (const reason of [
    "Connection timed out",
    "Liveness check timed out (15000ms)",
    "Connection verification timed out (3000ms)",
  ]) {
    const failure = describeConnectionFailure(reason)!;
    expect(failure.code).toBe("HOST_UNRESPONSIVE");
    expect(failure.message).toMatch(/did not answer in time/);
    expect(failure.message).toMatch(/try again/i);
  }
  const named = describeConnectionFailure("Connection timed out", { hostLabel: "Studio Mac" })!;
  expect(named.code).toBe("HOST_UNRESPONSIVE");
  expect(named.message).toContain("Studio Mac");
});

test("an unknown but bounded code keeps its code and a safe actionable sentence", () => {
  const failure = describeConnectionFailure("SOME_NEW_HOST_VERDICT");
  expect(failure?.code).toBe("SOME_NEW_HOST_VERDICT");
  expect(failure?.message).toMatch(/try again|diagnostics/i);
});

test("raw, unbounded or empty error text never becomes a visible generic hang", () => {
  expect(describeConnectionFailure(null)).toBeNull();
  expect(describeConnectionFailure("")).toBeNull();
  expect(describeConnectionFailure("   ")).toBeNull();
  const raw = describeConnectionFailure("connect ECONNREFUSED 192.168.1.4:443");
  expect(raw?.code).toBe("ECONNREFUSED");
  expect(raw?.message).not.toContain("192.168.1.4");
  expect(raw?.message).toMatch(/diagnostics/i);
  expect(connectionFailureCode("token=private-secret")).toBeNull();
});

test("a spent relay allowance is named instead of a generic connection failure", () => {
  for (const raw of [
    "Unexpected server response: 429",
    "RELAY_REQUEST_ALLOWANCE_EXHAUSTED",
    "Too Many Requests",
  ]) {
    const result = describeConnectionFailure(raw)!;
    expect(result.code).toBe(RELAY_ALLOWANCE_EXHAUSTED_CODE);
    expect(result.message).toMatch(/allowance is used up/);
    expect(result.message).toMatch(/same Wi-Fi/);
  }
  expect(describeConnectionFailure("Connection timed out")?.code).not.toBe(
    RELAY_ALLOWANCE_EXHAUSTED_CODE,
  );
});
