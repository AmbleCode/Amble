import { expect, test } from "vitest";
import { ideStreamFailure, ideStreamFailureCopy } from "./vscodium-remote-failure";

test("only bounded upper-case codes reach the screen", () => {
  expect(ideStreamFailure(new Error("PREVIEW_ACCESS_UNAVAILABLE"))).toBe(
    "PREVIEW_ACCESS_UNAVAILABLE",
  );
  expect(ideStreamFailure(new Error("fetch failed: http://10.0.0.5:6767/secret"))).toBe(
    "PREVIEW_CLIENT_UNAVAILABLE",
  );
  expect(ideStreamFailure("PREVIEW_ACCESS_DENIED")).toBe("PREVIEW_CLIENT_UNAVAILABLE");
});

test("every failure reads as a sentence and an unpaired computer offers the fix", () => {
  expect(ideStreamFailureCopy("OWNER_REPAIR_REQUIRED").action).toBe("hosts");
  for (const code of ["OWNER_REPAIR_REQUIRED", "PREVIEW_CLIENT_UNAVAILABLE", "ANYTHING_NEW"])
    expect(ideStreamFailureCopy(code).message).not.toContain(code);
});
