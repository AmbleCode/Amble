import { expect, test, vi } from "vitest";
import { getInstallRecipe, installStoreTool } from "./install.js";
import { STORE_SUBMISSION_CODES } from "./errors.js";

test("runs the whitelisted gem recipe", async () => {
  const run = vi.fn().mockResolvedValue({ ok: true, stdout: "done", stderr: "" });
  const result = await installStoreTool({ run }, "fastlane-gem");
  expect(run).toHaveBeenCalledWith("gem", ["install", "fastlane"]);
  expect(result.ok).toBe(true);
});

test("reports the command a prerequisite shows", () => {
  expect(getInstallRecipe("fastlane-brew").commandLine).toBe("brew install fastlane");
});

test("refuses a recipe that is not in the whitelist", () => {
  expect(() => getInstallRecipe("rm-rf" as never)).toThrowError(
    expect.objectContaining({ code: STORE_SUBMISSION_CODES.installUnknownRecipe }),
  );
});
