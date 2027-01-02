import { describe, expect, it } from "vitest";
import { botMissingPartsNote } from "./index.js";

describe("Bot missing parts note", () => {
  it("says nothing when everything loaded", () => {
    expect(botMissingPartsNote([])).toBeNull();
  });

  it("names the parts the Bot goes on without", () => {
    expect(botMissingPartsNote([{ kind: "rules" }, { kind: "skill", name: "invoices" }])).toBe(
      "Answering without the rules it learned and these skills: invoices, because they did not load. Check them on the Bot's page.",
    );
  });
});
