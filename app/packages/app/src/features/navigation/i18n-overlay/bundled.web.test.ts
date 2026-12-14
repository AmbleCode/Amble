import { describe, expect, it } from "vitest";
import { readBundledOverlayLocale } from "./bundled.web";

// The web backend keeps the default catalog in the entry chunk and returns a
// promise for every other language, so Metro can emit one chunk per locale.
describe("web bundled overlay locale", () => {
  it("serves English synchronously", () => {
    const english = readBundledOverlayLocale("en");
    expect(english).toBeTruthy();
    expect(english).not.toBeInstanceOf(Promise);
  });

  it.each(["ar", "es", "fr", "ja", "ko", "pt-BR", "ru", "zh-CN", "uk"])(
    "loads %s through an asynchronous catalog",
    async (locale) => {
      const pending = readBundledOverlayLocale(locale);
      expect(pending).toBeInstanceOf(Promise);
      expect(await pending).toBeTruthy();
    },
  );

  it("returns undefined for an unknown language", () => {
    expect(readBundledOverlayLocale("de")).toBeUndefined();
  });
});
