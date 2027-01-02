import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const config = readFileSync(new URL("../../../../electron-builder.yml", import.meta.url), "utf8");
const section = (name: string) =>
  config.split(new RegExp(`^${name}:`, "m"))[1]?.split(/^\S/m)[0] ?? "";

describe("packaged tray icon", () => {
  // getWindowIconPath in main.ts reads it from resources, and no icon means no tray.
  it.each([
    ["win", "icon.ico"],
    ["mac", "icon.png"],
    ["linux", "icon.png"],
  ])("ships in the %s resources", (platform, file) => {
    expect(section(platform)).toMatch(new RegExp(`from: assets/${file}\\r?\\n\\s+to: ${file}`));
  });
});
