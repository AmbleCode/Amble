import { describe, expect, it } from "vitest";
import { BotDocumentSchema, downgradeHandoffNotes } from "./bots.js";

describe("bot hand-off note", () => {
  const bot = { id: "b", name: "B", instructions: "", spaceId: null };
  const document = (handoffNote?: string) => ({
    version: 1 as const,
    bots: [{ ...bot, ...(handoffNote !== undefined ? { handoffNote } : {}) }],
    spaces: [],
    projects: [],
    chats: [],
  });

  it("carries one line of at most 120 characters", () => {
    expect(BotDocumentSchema.safeParse(document("Draft launches and press notes")).success).toBe(
      true,
    );
    expect(BotDocumentSchema.safeParse(document("x".repeat(120))).success).toBe(true);
    expect(BotDocumentSchema.safeParse(document("x".repeat(121))).success).toBe(false);
  });

  it("keeps the note exactly as it was saved", () => {
    const parsed = BotDocumentSchema.safeParse(document("  Draft launches  "));
    expect(parsed.success && parsed.data.bots[0]?.handoffNote).toBe("  Draft launches  ");
  });

  it("projects the note away for a peer that predates it", () => {
    const projected = downgradeHandoffNotes(document("Draft launches"));
    expect(projected.bots[0]).not.toHaveProperty("handoffNote");
    expect(projected.bots[0]?.id).toBe("b");
  });

  it("leaves a document without notes untouched", () => {
    const plain = document();
    expect(downgradeHandoffNotes(plain)).toBe(plain);
  });
});
