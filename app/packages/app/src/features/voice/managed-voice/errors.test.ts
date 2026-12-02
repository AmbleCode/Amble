import { expect, test } from "vitest";
import { managedVoiceFailureMessage } from "./errors";

test("verification recovery names Settings and retry without changing the allowance", () => {
  const message = managedVoiceFailureMessage(new Error("VOICE_VERIFICATION_REQUIRED"));
  expect(message).toContain("Settings > Account");
  expect(message).toContain("retry this recording");
  expect(message).toContain("allowance is unchanged");
  expect(managedVoiceFailureMessage("VOICE_VERIFICATION_REQUIRED")).toBe(message);
  expect(
    managedVoiceFailureMessage(new Error("private detail VOICE_VERIFICATION_REQUIRED")),
  ).toBeNull();
});
