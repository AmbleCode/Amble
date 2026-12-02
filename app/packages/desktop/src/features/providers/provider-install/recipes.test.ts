import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "vitest";
import { PROVIDER_INSTALL_RECIPES } from "./recipes.js";
test.each(PROVIDER_INSTALL_RECIPES)(
  "$id uses a fixed registry lock with integrity for every dependency",
  async (recipe) => {
    expect(recipe.version).toMatch(/^\d+\.\d+\.\d+$/);
    const lock = JSON.parse(
      await readFile(path.join(__dirname, "assets", recipe.id + ".json"), "utf8"),
    );
    expect(lock.packages[""].dependencies).toEqual(recipe.dependencies);
    for (const [name, entry] of Object.entries(lock.packages) as [
      string,
      { resolved: string; integrity: string },
    ][]) {
      if (!name) continue;
      expect(entry.resolved).toMatch(/^https:\/\/registry\.npmjs\.org\//);
      expect(entry.integrity).toMatch(/^sha512-/);
    }
  },
);
