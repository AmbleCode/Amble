import { describe, expect, test } from "vitest";
import { PROACTIVITY_GUIDANCE } from "./proactivity-guidance.js";
import { botsAssistantSystemPrompt } from "./tools.js";

const flat = (text: string) => text.replace(/\s+/g, " ");

describe("Bot proactivity guidance", () => {
  test("every Bot's prompt carries it, before the Bot's own instructions", () => {
    const prompt = botsAssistantSystemPrompt("Watch my invoices.");
    expect(prompt).toContain(PROACTIVITY_GUIDANCE);
    expect(prompt.indexOf(PROACTIVITY_GUIDANCE)).toBeLessThan(prompt.indexOf("Watch my invoices."));
  });

  test("leaves Amble's approvals in charge and adds no new limit", () => {
    expect(flat(PROACTIVITY_GUIDANCE)).toContain("Amble asks the person before");
    expect(flat(PROACTIVITY_GUIDANCE)).toContain("let Amble ask");
  });

  test("a wake-up with nothing to report ends quietly and never repeats or nags", () => {
    expect(flat(PROACTIVITY_GUIDANCE)).toContain(
      "If nothing earns a message, end your turn without writing anything.",
    );
    expect(flat(PROACTIVITY_GUIDANCE)).toContain("do not nag about an offer they did not");
    expect(flat(PROACTIVITY_GUIDANCE)).toContain(
      "say nothing about what they cancelled or declined",
    );
  });

  test("says Amble, never the product it was inspired by", () => {
    expect(PROACTIVITY_GUIDANCE).not.toMatch(/muse|paseo|lyre/i);
  });
});
