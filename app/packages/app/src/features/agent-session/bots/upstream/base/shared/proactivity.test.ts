import { describe, expect, it } from "vitest";
import {
  PROACTIVITY_GUIDANCE,
  howToWorkGuidance,
  runModeGuidance,
  workingGuidance,
} from "./bot-prompt";

const flat = (text: string) => text.replace(/\s+/g, " ");

describe("proactivity in the shared Bot prompt", () => {
  it("is its own section in the working rules, after how to work", () => {
    const sections = workingGuidance({ untrusted: "x" }).join("\n");
    expect(sections).toContain(`<proactivity>\n${PROACTIVITY_GUIDANCE}\n</proactivity>`);
    expect(sections.indexOf("<how_to_work>")).toBeLessThan(sections.indexOf("<proactivity>"));
  });

  it("no longer forbids following a request through", () => {
    const rules = flat(howToWorkGuidance());
    expect(rules).toContain("Do not start unrelated work nobody asked for");
    expect(rules).not.toContain("Do not start work nobody asked for");
  });

  it("gives a routine and a check-in the same look, ending quietly when nothing earns a message", () => {
    for (const mode of ["routine", "check-in"] as const) {
      const text = flat(runModeGuidance(mode));
      expect(text).toContain("the one thing most worth their attention now, or nothing");
      expect(text).toContain("do not nag about an offer they did not answer");
      expect(text).toContain("end your turn without writing anything");
    }
    expect(runModeGuidance("attended")).toBe("");
  });

  it("keeps Amble's approvals in charge and says Amble", () => {
    expect(flat(PROACTIVITY_GUIDANCE)).toContain("Amble asks the person before");
    expect(PROACTIVITY_GUIDANCE).not.toMatch(/muse|paseo|lyre/i);
  });
});
