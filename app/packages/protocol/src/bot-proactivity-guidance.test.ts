import { describe, expect, it } from "vitest";
import {
  PROACTIVITY_AIMS_LINES,
  PROACTIVITY_LOOK_LINES,
  PROACTIVITY_UNSEEN_LINES,
} from "./bot-proactivity-guidance.js";

const flat = (lines: readonly string[]) => lines.join(" ").replace(/\s+/g, " ");

describe("the one copy of the Bot proactivity wording", () => {
  it("keeps Amble's approvals in charge and says Amble", () => {
    const all = flat([
      ...PROACTIVITY_AIMS_LINES,
      ...PROACTIVITY_LOOK_LINES,
      ...PROACTIVITY_UNSEEN_LINES,
    ]);
    expect(all).toContain("Amble asks the person before");
    expect(all).toContain("let Amble ask");
    expect(all).not.toMatch(/muse|paseo|lyre/i);
  });

  it("ends a look with nothing to report in one short line, without repeats or nagging", () => {
    const look = flat(PROACTIVITY_LOOK_LINES);
    expect(look).toContain("the one thing most worth their attention now, or nothing");
    expect(look).toContain("do not nag about an offer they did not answer");
    expect(look).toContain("say nothing about what they cancelled or declined");
    expect(look).toContain("If nothing earns a message, end your turn without writing anything.");
  });
});
