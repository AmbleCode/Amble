import { describe, expect, it } from "vitest";
import { FormArgsSchema } from "./song-generative-results.js";

const form = (id: string, label: string) => ({
  title: "Backup setup",
  fields: [{ id, label, type: "text" as const }],
});

describe("Bot forms and passphrases", () => {
  it.each([
    ["key", "Passphrase"],
    ["borg_pass_phrase", "Repository key"],
    ["answer", "Your GPG pass-phrase"],
  ])("refuses a form field %s / %s", (id, label) => {
    expect(FormArgsSchema.safeParse(form(id, label)).success).toBe(false);
  });

  it("still allows an ordinary field", () => {
    expect(FormArgsSchema.safeParse(form("pass", "Boarding pass number")).success).toBe(true);
  });
});
