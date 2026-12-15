import { expect, test } from "vitest";
import { fitDesktopFrame } from "./native-layout";

test("fits the selected desktop screen inside a phone viewport without pointer letterboxing", () => {
  expect(
    fitDesktopFrame({ width: 390, height: 700 }, { width: 1920, height: 1080 }),
  ).toEqual({
    width: 390,
    height: 219.375,
  });
  expect(
    fitDesktopFrame({ width: 800, height: 400 }, { width: 1200, height: 800 }),
  ).toEqual({
    width: 600,
    height: 400,
  });
  expect(
    fitDesktopFrame({ width: 0, height: 400 }, { width: 1200, height: 800 }),
  ).toEqual({
    width: 0,
    height: 0,
  });
});

test("reserves the home-indicator inset only for a standalone, non-fullscreen viewer", async () => {
  const { desktopBottomInset } = await import("./native-layout");
  expect(
    desktopBottomInset({ embedded: false, fullscreen: false, inset: 34 }),
  ).toBe(34);
  expect(
    desktopBottomInset({ embedded: true, fullscreen: false, inset: 34 }),
  ).toBe(0);
  expect(
    desktopBottomInset({ embedded: false, fullscreen: true, inset: 34 }),
  ).toBe(0);
});
