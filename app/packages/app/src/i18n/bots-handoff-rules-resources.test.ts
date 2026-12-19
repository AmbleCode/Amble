import { describe, expect, it } from "vitest";
import { botsHandoffRulesResources as resources } from "./resources/bots-handoff-rules";

const fields = (text: string) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]);

describe("Can hand work to strings", () => {
  it.each(Object.entries(resources))("%s matches English keys and fields", (_locale, strings) => {
    expect(Object.keys(strings)).toEqual(Object.keys(resources.en));
    for (const [key, text] of Object.entries(strings)) {
      expect(text.trim()).not.toBe("");
      expect(fields(text)).toEqual(fields(resources.en[key as keyof typeof resources.en]));
    }
  });
});
