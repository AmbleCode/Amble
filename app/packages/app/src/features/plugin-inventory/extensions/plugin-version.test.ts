import { describe, expect, test } from "vitest";
import { comparePluginVersions, isNewerPluginVersion, parsePluginVersion } from "./plugin-version";

describe("plugin versions", () => {
  test("orders by SemVer precedence, including prereleases", () => {
    const ordered = [
      "0.1.0-alpha",
      "0.1.0-alpha.1",
      "0.1.0-alpha.beta",
      "0.1.0-preview.2",
      "0.1.0-preview.10",
      "0.1.0",
      "0.1.1",
      "0.2.0",
      "1.0.0",
    ];
    for (let index = 1; index < ordered.length; index += 1) {
      expect(comparePluginVersions(ordered[index - 1], ordered[index])).toBe(-1);
      expect(comparePluginVersions(ordered[index], ordered[index - 1])).toBe(1);
      expect(isNewerPluginVersion(ordered[index], ordered[index - 1])).toBe(true);
      expect(isNewerPluginVersion(ordered[index - 1], ordered[index])).toBe(false);
    }
  });

  test("an equal version is not newer", () => {
    expect(comparePluginVersions("0.1.0-preview.6", "0.1.0-preview.6")).toBe(0);
    expect(isNewerPluginVersion("0.1.0", "0.1.0")).toBe(false);
  });

  test("invalid versions never compare as newer", () => {
    for (const bad of ["1", "1.0", "v1.0.0", "01.0.0", "1.0.0+build", "1.0.0-", "latest", ""]) {
      expect(parsePluginVersion(bad)).toBeNull();
      expect(isNewerPluginVersion(bad, "0.0.1")).toBe(false);
      expect(isNewerPluginVersion("9.9.9", bad)).toBe(false);
    }
  });
});
