import { describe, expect, it } from "vitest";
import { readBundledOverlayLocale } from "@/features/navigation/i18n-overlay";
import { chatRecapCompactResources } from "./resources/chat-recap-compact";

describe("chat recap and compaction strings", () => {
  const locales = Object.keys(chatRecapCompactResources) as Array<
    keyof typeof chatRecapCompactResources
  >;

  it.each(locales)("%s is complete and reaches the loaded catalog", async (locale) => {
    const strings = chatRecapCompactResources[locale];
    expect(Object.keys(strings)).toEqual(Object.keys(chatRecapCompactResources.en));
    for (const text of Object.values(strings)) expect(text.trim()).not.toBe("");
    expect(await readBundledOverlayLocale(locale)).toMatchObject({
      chatRecapCompact: strings,
    });
  });
});
