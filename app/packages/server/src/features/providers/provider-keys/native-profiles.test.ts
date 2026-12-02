import { expect, it } from "vitest";
import { nativeAccountEnvironment } from "./native-profiles.js";

it("blanks every cloud-endpoint selector so a signed-in Claude account never meets a Foundry host", () => {
  const env = nativeAccountEnvironment("claude", "/home/account");
  for (const name of [
    "CLAUDE_CODE_USE_FOUNDRY",
    "ANTHROPIC_FOUNDRY_RESOURCE",
    "ANTHROPIC_FOUNDRY_BASE_URL",
    "ANTHROPIC_FOUNDRY_API_KEY",
    "ANTHROPIC_BASE_URL",
  ])
    expect(env[name]).toBe("");
});
