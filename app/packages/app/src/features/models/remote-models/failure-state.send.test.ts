import { describe, expect, it } from "vitest";
import { describeSendFailure } from "./failure-state";

const t = (key: string) => `[${key}]`;

describe("describeSendFailure", () => {
  it("replaces the bare host code with a plain sentence", () => {
    expect(describeSendFailure("REMOTE_MODEL_DENIED", t)).toBe(
      "[composer.errors.remoteAccountNeedsManagement]",
    );
  });

  it("leaves every other message exactly as it came", () => {
    expect(describeSendFailure("Failed to send message", t)).toBe("Failed to send message");
    expect(describeSendFailure(undefined, t)).toBeUndefined();
    expect(describeSendFailure(null, t)).toBeNull();
  });
});
