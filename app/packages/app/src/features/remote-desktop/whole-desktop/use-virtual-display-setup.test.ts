import { describe, expect, it } from "vitest";
import { setupMessage } from "./use-virtual-display-setup";

describe("setupMessage", () => {
  it("is silent on success and explains every other outcome", () => {
    expect(setupMessage({ status: "done" })).toBeUndefined();
    expect(setupMessage({ status: "cancelled" })).toMatch(/Nothing changed/);
    expect(setupMessage({ status: "unsupported", reason: "not-all-users-install" })).toMatch(
      /all-users/,
    );
    expect(
      setupMessage({ status: "unsupported", reason: "not-all-users-install", install: "per-user" }),
    ).toMatch(/your account only/);
    expect(
      setupMessage({
        status: "unsupported",
        reason: "not-all-users-install",
        install: "development",
      }),
    ).toMatch(/development or unpackaged/);
    expect(setupMessage({ status: "failed", code: 60 })).toMatch(/code 60/);
  });
});
