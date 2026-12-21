import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { unpackedPath } from "./unpacked.js";

describe("screen ask pages in the packaged app", () => {
  it("loads them from the unpacked copy, on either path separator", () => {
    expect(unpackedPath("/A/resources/app.asar/dist/ui/ask.html")).toBe(
      "/A/resources/app.asar.unpacked/dist/ui/ask.html",
    );
    expect(unpackedPath("C:\\A\\resources\\app.asar\\dist\\ui\\ask.html")).toBe(
      "C:\\A\\resources\\app.asar.unpacked\\dist\\ui\\ask.html",
    );
  });

  it("leaves a development path and an already unpacked path alone", () => {
    for (const value of ["/repo/dist/ui/ask.html", "/A/app.asar.unpacked/dist/ui/ask.html"]) {
      expect(unpackedPath(value)).toBe(value);
    }
  });

  it("unpacks every page the feature shows", () => {
    const config = readFileSync(path.join(__dirname, "../../../electron-builder.yml"), "utf8");
    const unpack = config.slice(config.indexOf("\nasarUnpack:"));
    expect(unpack).toContain("- dist/features/screen-ask/ui/**");
    expect(unpack).toContain("- node_modules/react-screenshots/dist/**");
  });
});
