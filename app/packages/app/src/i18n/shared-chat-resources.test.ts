import { describe, expect, it } from "vitest";
import { sharedChatResources, type SharedChatKey } from "./resources/shared-chat";

const en = sharedChatResources.en;
const keys = Object.keys(en) as SharedChatKey[];
const placeholders = (text: string) => (text.match(/\{\{\w+\}\}/g) ?? []).sort();
const codes = (text: string) => text.match(/WORKSPACE_SHARE_[A-Z_]+/g) ?? [];
const others = Object.entries(sharedChatResources).filter(([locale]) => locale !== "en");

describe("shared chat translations", () => {
  it.each(others)("%s translates every sentence", (_locale, copy) => {
    expect(Object.keys(copy).sort()).toEqual([...keys].sort());
    // A single word can be the same in two languages; a phrase left in English cannot.
    expect(keys.filter((key) => en[key].includes(" ") && copy[key] === en[key])).toEqual([]);
  });

  it.each(others)("%s keeps names, times and diagnostic codes", (_locale, copy) => {
    for (const key of keys) {
      expect(placeholders(copy[key]), key).toEqual(placeholders(en[key]));
      expect(codes(copy[key]), key).toEqual(codes(en[key]));
    }
  });
});
