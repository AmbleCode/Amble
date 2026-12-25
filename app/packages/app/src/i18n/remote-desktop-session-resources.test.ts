import { describe, expect, it } from "vitest";
import { remoteDesktopSessionResources } from "./resources/remote-desktop-session";
import { enLocalized } from "@/features/navigation/i18n-overlay/locales/en";

function flatten(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") return [[prefix, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}
const fields = (text: string) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

describe("remote desktop session strings", () => {
  const english = flatten(remoteDesktopSessionResources.en);
  const locales = Object.keys(remoteDesktopSessionResources) as Array<
    keyof typeof remoteDesktopSessionResources
  >;

  it("covers every supported locale", () => {
    expect([...locales].sort()).toEqual([
      "ar",
      "en",
      "es",
      "fr",
      "ja",
      "ko",
      "pt-BR",
      "ru",
      "uk",
      "zh-CN",
    ]);
  });

  it.each(locales)("%s has the same nonempty keys and fields as English", (locale) => {
    const entries = flatten(remoteDesktopSessionResources[locale]);
    expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
    for (const [index, [key, text]] of entries.entries()) {
      expect(text.trim(), `${locale} ${key}`).not.toBe("");
      expect(fields(text), `${locale} ${key}`).toEqual(fields(english[index]![1]));
    }
  });

  it("serves the English catalog under remoteDesktopSession", () => {
    expect((enLocalized as Record<string, unknown>).remoteDesktopSession).toEqual(
      remoteDesktopSessionResources.en,
    );
  });

  it("is composed into every overlay locale and Ukrainian", async () => {
    const modules = await Promise.all(
      ["ar", "es", "fr", "ja", "ko", "pt-BR", "ru", "zh-CN"].map(
        (locale) => import(`@/features/navigation/i18n-overlay/locales/${locale}.ts`),
      ),
    );
    const uk = await import("./resources/uk");
    const catalogs = [...modules, uk].map((module) => Object.values(module));
    for (const exported of catalogs)
      expect(
        exported.some(
          (value) => typeof value === "object" && value !== null && "remoteDesktopSession" in value,
        ),
      ).toBe(true);
  });

  it("names a wake message for every typed denial the wake trigger can report", () => {
    expect(Object.keys(remoteDesktopSessionResources.en.wake.denied).sort()).toEqual([
      "ACCOUNT_AUTH_REQUIRED",
      "WAKE_PERMISSION_DENIED",
      "WAKE_SEND_FAILED",
      "WAKE_UNAVAILABLE",
    ]);
  });
});
