import { describe, expect, it } from "vitest";
import { BotDocumentSchema, downgradeMascots } from "./bots.js";
import { BotPetIdSchema, BotPetsRequestSchema, BotPetsSessionRequestSchema } from "./bot-pets.js";

describe("bot pet library schemas", () => {
  it("accepts one-segment ids only", () => {
    expect(BotPetIdSchema.safeParse("3f2a-bc").success).toBe(true);
    for (const id of ["", "../x", "a/b", "a\b", ".hidden", "a b", "a".repeat(65)])
      expect(BotPetIdSchema.safeParse(id).success).toBe(false);
  });
  it("rejects unknown fields and unknown actions", () => {
    expect(BotPetsRequestSchema.safeParse({ action: "list", path: "/" }).success).toBe(false);
    expect(BotPetsRequestSchema.safeParse({ action: "copy", id: "a" }).success).toBe(false);
  });
  it("bounds the sheet in a put", () => {
    const put = {
      action: "put",
      id: "a",
      name: "n",
      mime: "image/png",
      width: 1536,
      height: 1872,
      createdAt: 1,
    };
    expect(BotPetsRequestSchema.safeParse({ ...put, data: "AAAA" }).success).toBe(true);
    expect(BotPetsRequestSchema.safeParse({ ...put, data: "A".repeat(6_000_000) }).success).toBe(
      false,
    );
    expect(
      BotPetsRequestSchema.safeParse({ ...put, mime: "image/svg+xml", data: "AAAA" }).success,
    ).toBe(false);
  });
  it("requires a request id on the session message", () => {
    expect(
      BotPetsSessionRequestSchema.safeParse({
        type: "song.pets.request",
        request: { action: "list" },
      }).success,
    ).toBe(false);
  });
});

describe("bot mascot compatibility", () => {
  const bot = { id: "b", name: "B", instructions: "", spaceId: null };
  const document = (mascot?: string) => ({
    version: 1 as const,
    bots: [{ ...bot, ...(mascot ? { mascot } : {}) }],
    spaces: [],
    projects: [],
    chats: [],
  });
  it("carries a mascot only in the new shape", () => {
    expect(BotDocumentSchema.safeParse(document("mypet:abc")).success).toBe(true);
    expect(downgradeMascots(document("mypet:abc")).bots[0]).not.toHaveProperty("mascot");
  });
  it("leaves a document without mascots untouched", () => {
    const plain = document();
    expect(downgradeMascots(plain)).toBe(plain);
  });
});
