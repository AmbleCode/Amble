import { describe, expect, it } from "vitest";
import { attachmentReaderResources } from "./resources/attachment-reader";

describe("attachment reader resources", () => {
  it("covers every supported locale with the same non-empty keys", () => {
    const keys = Object.keys(attachmentReaderResources.en).sort();
    for (const locale of Object.keys(
      attachmentReaderResources,
    ) as (keyof typeof attachmentReaderResources)[]) {
      const copy = attachmentReaderResources[locale];
      expect(Object.keys(copy).sort(), locale).toEqual(keys);
      for (const value of Object.values(copy)) expect(value.trim().length).toBeGreaterThan(0);
    }
  });

  it("is composed into the English catalog", async () => {
    const { enPorted } = await import("./resources/amble-ported");
    expect(enPorted.attachmentReader).toEqual(attachmentReaderResources.en);
  });
});
