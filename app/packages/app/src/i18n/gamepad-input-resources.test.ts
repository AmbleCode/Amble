import { describe, expect, it } from "vitest";
import { gamepadInputResources } from "./resources/gamepad-input";

describe("gamepad strings", () => {
  const locales = Object.keys(gamepadInputResources) as Array<keyof typeof gamepadInputResources>;

  it("covers every supported locale with a short, nonempty label", () => {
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
      const text = gamepadInputResources[locale].toggle;
      expect(text.trim(), locale).not.toBe("");
      expect(text.length, locale).toBeLessThanOrEqual(30);
    }
  });

  it("is composed into every locale catalog under the key the viewer reads", async () => {
    const catalogs = await Promise.all([
      import("./resources/amble-locale-ar"),
      import("./resources/amble-locale-es"),
      import("./resources/amble-locale-fr"),
      import("./resources/amble-locale-ja"),
      import("./resources/amble-locale-ko"),
      import("./resources/amble-locale-pt-BR"),
      import("./resources/amble-locale-ru"),
      import("./resources/amble-locale-zh-CN"),
      import("./resources/amble-ported"),
      import("./resources/uk"),
    ]);
    const hasKey = (value: unknown) =>
      typeof value === "object" && value !== null && "gamepad" in value;
    const composed = catalogs.filter((module) => Object.values(module).some(hasKey));
    expect(composed.length).toBe(10);
  });
});
