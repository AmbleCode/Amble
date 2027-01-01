import { describe, expect, test } from "vitest";
import { pairingFailure } from "./pairing-failure";

describe("nearby pairing failure copy", () => {
  test.each([
    ["OWNER_PAIRING_RATE_LIMITED", /too many pairing attempts/i],
    ["OWNER_INVITATION_TYPE_MISMATCH", /different kind of access/i],
    ["OWNER_ACCESS_LIMIT", /paired-device limit/i],
    ["OWNER_REPAIR_REQUIRED", /update Amble on your computer/i],
    ["OWNER_ENROLLMENT_UNSAVED_FILES", /save your open files/i],
    ["OWNER_ENROLLMENT_BUSY", /another computer is being paired/i],
    ["OWNER_ENROLLMENT_IN_PROGRESS", /already being paired/i],
    ["OWNER_NATIVE_CLIENT_REQUIRED", /mobile or desktop app/i],
    ["BROWSER_LAN_PAIRING_UNSUPPORTED", /relay Full Access invitation/i],
  ])("keeps %s distinct from a wrong code", (code, copy) => {
    const message = pairingFailure(new Error(code));
    expect(message).toMatch(copy);
    expect(message).toContain(`(${code})`);
  });
  test("an unknown failure stays the generic invitation denial", () => {
    expect(pairingFailure(new Error("some transport detail"))).toBe(
      "Check the six-digit code shown on your computer, or ask it for a new one. (OWNER_INVITATION_DENIED)",
    );
    expect(pairingFailure(undefined)).toContain("(OWNER_INVITATION_DENIED)");
  });
  test("a code wrapped by Electron IPC keeps its distinct sentence", () => {
    const wrapped = new Error(
      "Error invoking remote method 'lyre:remote-owner:enroll': Error: OWNER_PAIRING_RATE_LIMITED",
    );
    const message = pairingFailure(wrapped);
    expect(message).toMatch(/too many pairing attempts/i);
    expect(message).toContain("(OWNER_PAIRING_RATE_LIMITED)");
  });
  test("a schema dump with no bounded code keeps the generic denial", () => {
    const dump = new Error(
      '[{"expected":"string","code":"invalid_type","path":["principalId"],"message":"Invalid input: expected string, received undefined"}]',
    );
    expect(pairingFailure(dump)).toContain("(OWNER_INVITATION_DENIED)");
  });
});

test("does not blame the code for a version mismatch or a dropped network", () => {
  const schema = Object.assign(new Error('[{"code":"invalid_value"}]'), { name: "ZodError" });
  expect(pairingFailure(schema)).toContain("different version of Amble");
  expect(pairingFailure(new TypeError("Network request failed"))).toContain("Couldn't reach");
});
