import { describe, expect, it } from "vitest";
import { chatHistoryResources } from "./resources/chat-history";

describe("chat history resources", () => {
  it("covers every supported locale with the same non-empty keys", () => {
    const keys = Object.keys(chatHistoryResources.en).sort();
    for (const locale of Object.keys(
      chatHistoryResources,
    ) as (keyof typeof chatHistoryResources)[]) {
      const copy = chatHistoryResources[locale];
      expect(Object.keys(copy).sort(), locale).toEqual(keys);
      for (const value of Object.values(copy)) expect(value.trim().length).toBeGreaterThan(0);
    }
  });

  it("is composed into the English catalog", async () => {
    const { enPorted } = await import("./resources/amble-ported");
    expect(enPorted.chatHistory).toEqual(chatHistoryResources.en);
  });
});
