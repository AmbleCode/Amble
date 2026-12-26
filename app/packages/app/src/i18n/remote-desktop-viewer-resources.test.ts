import { describe, expect, it } from "vitest";
import { remoteDesktopViewerResources } from "./resources/remote-desktop-viewer";

interface Tree {
  [key: string]: string | Tree;
}
const leaves = (tree: Tree, prefix = ""): Array<[string, string]> =>
  Object.entries(tree).flatMap(([key, value]) =>
    typeof value === "string"
      ? [[`${prefix}${key}`, value] as [string, string]]
      : leaves(value, `${prefix}${key}.`),
  );
const fields = (text: string) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

describe("Remote Desktop viewer strings", () => {
  const english = leaves(remoteDesktopViewerResources.en);
  const locales = Object.keys(remoteDesktopViewerResources) as Array<
    keyof typeof remoteDesktopViewerResources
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
    const entries = leaves(remoteDesktopViewerResources[locale]);
    expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
    for (const [index, [key, text]] of entries.entries()) {
      expect(text.trim(), `${locale} ${key}`).not.toBe("");
      expect(fields(text), `${locale} ${key}`).toEqual(fields(english[index]![1]));
    }
  });

  it.each(locales)("%s names Amble in the disconnect and error lines", (locale) => {
    const { messages } = remoteDesktopViewerResources[locale];
    expect(messages.screenSharingOff).toContain("Amble");
    expect(messages.screenUnreachable).toContain("Amble");
    for (const [, text] of leaves(remoteDesktopViewerResources[locale]))
      expect(text).not.toMatch(/paseo|lyre/i);
  });

  it("replaces the dead-end line with the next step, in every language", () => {
    const old =
      "Screen sharing is disconnected on this computer. Reconnect Amble here, then try again.";
    for (const locale of locales)
      expect(remoteDesktopViewerResources[locale].messages.screenSharingOff).not.toBe(old);
    expect(remoteDesktopViewerResources.en.messages.screenSharingOff).toBe(
      "Screen sharing is off on this computer. Open Amble there and choose Reconnect, then try again.",
    );
    expect(remoteDesktopViewerResources.en.messages.keepRunning).toBe(
      "Your apps and agents keep running when you disconnect.",
    );
  });

  it("is composed into every locale catalog", async () => {
    const catalogs = await Promise.all([
      import("@/features/navigation/i18n-overlay/locales/ar"),
      import("@/features/navigation/i18n-overlay/locales/en"),
      import("@/features/navigation/i18n-overlay/locales/es"),
      import("@/features/navigation/i18n-overlay/locales/fr"),
      import("@/features/navigation/i18n-overlay/locales/ja"),
      import("@/features/navigation/i18n-overlay/locales/ko"),
      import("@/features/navigation/i18n-overlay/locales/pt-BR"),
      import("@/features/navigation/i18n-overlay/locales/ru"),
      import("@/features/navigation/i18n-overlay/locales/zh-CN"),
      import("./resources/uk"),
    ]);
    const hasNamespace = (value: unknown) =>
      typeof value === "object" && value !== null && "remoteDesktopViewer" in value;
    const composed = catalogs.flatMap((module) => Object.values(module).filter(hasNamespace));
    expect(composed.length).toBeGreaterThanOrEqual(10);
  });
});
