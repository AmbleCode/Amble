import { expect, test } from "vitest";
import { buildDefaultSystemPrompt } from "./system-prompt.js";

test("the built-in prompt names only the tools the agent has", () => {
  const base = buildDefaultSystemPrompt({ orchestration: false, browser: false });
  const both = buildDefaultSystemPrompt({ orchestration: true, browser: true });

  expect(base).toContain("Amble is a graphical user interface for agents.");
  expect(base).not.toContain("tools are enabled");
  expect(both).toContain("Amble orchestration tools are enabled");
  expect(both).toContain("read the `amble` skill");
  expect(both).toContain("Amble browser tools are enabled");
  // Copilot's native instruction file rejects an at sign.
  expect(both).not.toContain("@");
});
