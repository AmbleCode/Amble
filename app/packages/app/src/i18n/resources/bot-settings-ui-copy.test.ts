import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BOT_SETTINGS_UI_COPY, withBotSettingsUiCopy } from "./bot-settings-ui-copy";

function placeholders(value: string): string[] {
  return [...value.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]!).sort();
}

describe("Bot settings UI copy", () => {
  const locales = Object.keys(BOT_SETTINGS_UI_COPY) as Array<
    keyof typeof BOT_SETTINGS_UI_COPY
  >;

  it("covers all supported locales with the same keys and non-empty strings", () => {
    const english = BOT_SETTINGS_UI_COPY.en;
    expect(locales.sort()).toEqual([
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
    for (const locale of locales) {
      const copy = BOT_SETTINGS_UI_COPY[locale];
      expect(Object.keys(copy).sort(), locale).toEqual(Object.keys(english).sort());
      for (const [key, value] of Object.entries(copy)) {
        expect(value.trim(), `${locale}:${key}`).not.toBe("");
        expect(placeholders(value), `${locale}:${key}`).toEqual(placeholders(english[key] ?? ""));
      }
    }
  });

  it("covers every literal sentence key used by the Bot creation and connection UI", () => {
    const root = join(__dirname, "..", "..", "features", "agent-session", "bots");
    const sources = ["create-bot.tsx", "app-connections-section.tsx"];
    const missing: string[] = [];
    for (const source of sources) {
      const text = readFileSync(join(root, source), "utf8");
      const matches = text.matchAll(/\bt\(\s*(["'`])((?:\\.|(?!\1)[^\\])*?)\1/g);
      for (const match of matches) {
        const key = match[2]!;
        if (!/^[A-Z]/.test(key)) continue;
        if (!(key in BOT_SETTINGS_UI_COPY.en)) missing.push(`${source}: ${key}`);
      }
    }
    for (const capability of [
      "Public research",
      "Memories",
      "Connected apps",
      "Learning proposals",
    ]) {
      if (!(capability in BOT_SETTINGS_UI_COPY.en)) missing.push(capability);
    }
    expect(missing).toEqual([]);
  });

  it("merges translated keys without replacing existing resources", () => {
    const merged = withBotSettingsUiCopy({ settings: { title: "Settings" } }, "es");
    expect(merged.settings.title).toBe("Settings");
    expect(merged["Apps & connections"]).toBe("Aplicaciones y conexiones");
  });
});
