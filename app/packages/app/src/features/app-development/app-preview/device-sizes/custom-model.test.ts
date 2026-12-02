import { describe, expect, test } from "vitest";
import { DEVICE_SIZE_PRESETS, DEVICE_TYPES } from "./catalog";
import { CustomSizesSchema, validateCustomSize, type CustomSize } from "./custom-model";

const draft = { name: "  Kiosk  ", width: "720", height: "1080" };
const saved: CustomSize = { id: "custom-kiosk", name: "Kiosk", width: 720, height: 1080 };

describe("custom device sizes", () => {
  test("validates exactly the submitted strings and trims the name", () => {
    expect(validateCustomSize(draft, [])).toEqual({
      value: { name: "Kiosk", width: 720, height: 1080 },
    });
    expect(validateCustomSize({ ...draft, width: "160", height: "3840" }, []).value).toMatchObject({
      width: 160,
      height: 3840,
    });
  });
  test.each(["", "159", "3841", "320.5", "-200", "1e3", "Infinity", "720px"])(
    "rejects invalid width and height %s",
    (value) => {
      expect(validateCustomSize({ ...draft, width: value }, []).error).toContain(
        "RUNTIME_PROFILE_UNSUPPORTED",
      );
      expect(validateCustomSize({ ...draft, height: value }, []).error).toContain("160 to 3840");
    },
  );
  test("rejects empty/long names, duplicate names and a full list", () => {
    expect(validateCustomSize({ ...draft, name: " " }, []).error).toContain("name");
    expect(validateCustomSize({ ...draft, name: "x".repeat(81) }, []).error).toContain("name");
    expect(validateCustomSize({ ...draft, name: " KIOSK " }, [saved]).error).toContain(
      "already uses",
    );
    expect(
      validateCustomSize(
        draft,
        Array.from({ length: 50 }, (_, index) => ({
          ...saved,
          id: String(index),
          name: String(index),
        })),
      ).error,
    ).toContain("50 maximum");
  });
  test("storage rejects malformed and out-of-bounds sizes", () => {
    expect(CustomSizesSchema.safeParse({ sizes: [saved] }).success).toBe(true);
    for (const bad of [
      { ...saved, width: -1 },
      { ...saved, height: 99999 },
      { ...saved, width: 200.5 },
      { ...saved, name: "" },
      { ...saved, extra: true },
    ])
      expect(CustomSizesSchema.safeParse({ sizes: [bad] }).success).toBe(false);
  });
});

test("catalog contains many devices under every device type and keeps legacy viewport IDs", () => {
  expect(DEVICE_SIZE_PRESETS.length).toBeGreaterThanOrEqual(55);
  expect(new Set(DEVICE_SIZE_PRESETS.map((preset) => preset.id)).size).toBe(
    DEVICE_SIZE_PRESETS.length,
  );
  for (const type of DEVICE_TYPES) {
    const devices = DEVICE_SIZE_PRESETS.filter((preset) => preset.category === type.id);
    expect(devices.length).toBeGreaterThanOrEqual(5);
    expect(devices.every((preset) => preset.manufacturer && preset.width && preset.height)).toBe(
      true,
    );
  }
  for (const preset of DEVICE_SIZE_PRESETS.filter((item) => item.width !== null)) {
    expect(Number.isInteger(preset.width)).toBe(true);
    expect(preset.width).toBeGreaterThanOrEqual(160);
    expect(preset.width).toBeLessThanOrEqual(3840);
  }
  expect(DEVICE_SIZE_PRESETS.find((preset) => preset.id === "iphone-14")).toMatchObject({
    width: 390,
    height: 844,
    iosSafeArea: { top: 47, bottom: 34 },
  });
  expect(DEVICE_SIZE_PRESETS.find((preset) => preset.id === "desktop-1440")).toMatchObject({
    width: 2560,
    height: 1440,
  });
  expect(DEVICE_SIZE_PRESETS.find((preset) => preset.id === "iphone-duo-inner")?.name).toContain(
    "approx.",
  );
});
