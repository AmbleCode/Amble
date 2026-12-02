import { describe, expect, test } from "vitest";
import { isHostAccessEnded } from "./host-access-ended";

describe("host access ended signal", () => {
  test.each([
    { authFailureReason: "incorrect_password" },
    { disconnectReason: "OWNER_ACCESS_REVOKED" },
    { lastError: "Transport closed: OWNER_ADMISSION_DENIED" },
    { lastError: "owner_repair_required" },
    { lastError: "OWNER_CREDENTIAL_DENIED" },
  ])("revocation or denial ends access: %j", (input) => {
    expect(isHostAccessEnded(input)).toBe(true);
  });

  test.each([
    {},
    { lastError: "Transport closed" },
    { disconnectReason: "Transport closed (code 1006)" },
    { lastError: "Transport error" },
    { disconnectReason: "client_closed" },
    { lastError: "OWNER_ADMISSION_UNAVAILABLE" },
    { lastError: "OWNER_STORAGE_UNAVAILABLE" },
    { lastError: "ACCOUNT_CLIENT_LIMIT" },
  ])("sleep, network loss and bare closes keep the last granted level: %j", (input) => {
    expect(isHostAccessEnded(input)).toBe(false);
  });
});
