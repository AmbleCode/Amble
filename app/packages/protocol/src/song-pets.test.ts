import { describe, expect, it } from "vitest";
import { SongBotDocumentSchema, downgradeMascots } from "./song-bots.js";
import {
  SongPetIdSchema,
  SongPetsRequestSchema,
  SongPetsSessionRequestSchema,
} from "./song-pets.js";

describe("song pet library schemas", () => {
  it("accepts one-segment ids only", () => {
    expect(SongPetIdSchema.safeParse("3f2a-bc").success).toBe(true);
    for (const id of ["", "../x", "a/b", "a\b", ".hidden", "a b", "a".repeat(65)])
      expect(SongPetIdSchema.safeParse(id).success).toBe(false);
  });
  it("rejects unknown fields and unknown actions", () => {
    expect(SongPetsRequestSchema.safeParse({ action: "list", path: "/" }).success).toBe(false);
    expect(SongPetsRequestSchema.safeParse({ action: "copy", id: "a" }).success).toBe(false);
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
    expect(SongPetsRequestSchema.safeParse({ ...put, data: "AAAA" }).success).toBe(true);
    expect(SongPetsRequestSchema.safeParse({ ...put, data: "A".repeat(6_000_000) }).success).toBe(
      false,
    );
    expect(
      SongPetsRequestSchema.safeParse({ ...put, mime: "image/svg+xml", data: "AAAA" }).success,
    ).toBe(false);
  });
  it("requires a request id on the session message", () => {
    expect(
      SongPetsSessionRequestSchema.safeParse({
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
    expect(SongBotDocumentSchema.safeParse(document("mypet:abc")).success).toBe(true);
    expect(downgradeMascots(document("mypet:abc")).bots[0]).not.toHaveProperty("mascot");
  });
  it("leaves a document without mascots untouched", () => {
    const plain = document();
    expect(downgradeMascots(plain)).toBe(plain);
  });
});
