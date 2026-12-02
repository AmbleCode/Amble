import { expect, test, vi } from "vitest";
import { getLocalModelInstallRecipe, installLocalModelTool } from "./install.js";
import { LOCAL_MODEL_CODES } from "./errors.js";

test("refuses the former Homebrew recipe without executing a command", async () => {
  const run = vi.fn().mockResolvedValue({ ok: true, stdout: "done", stderr: "" });
  await expect(installLocalModelTool({ run }, "ollama-brew")).rejects.toThrow();
  expect(run).not.toHaveBeenCalled();
});

test("does not expose the former recipe", () => {
  expect(() => getLocalModelInstallRecipe("ollama-brew")).toThrow();
});

test("refuses a recipe that is not in the whitelist", () => {
  expect(() => getLocalModelInstallRecipe("rm-rf" as never)).toThrowError(
    expect.objectContaining({ code: LOCAL_MODEL_CODES.installUnknownRecipe }),
  );
});
